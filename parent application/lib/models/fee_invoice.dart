class FeePaymentRecord {
  final String id;
  final String? paymentTransactionId;
  final double amountPaid;
  final String gateway;
  final String status;
  final DateTime? paidAt;
  final String? receiptNo;

  const FeePaymentRecord({
    required this.id,
    required this.amountPaid,
    required this.gateway,
    required this.status,
    this.paymentTransactionId,
    this.paidAt,
    this.receiptNo,
  });

  factory FeePaymentRecord.fromTransaction(Map<String, dynamic> json) {
    return FeePaymentRecord(
      id: (json['id'] ?? '').toString(),
      paymentTransactionId: (json['id'] ?? '').toString(),
      amountPaid: double.tryParse((json['amountPaid'] ?? '0').toString()) ?? 0,
      gateway: (json['gateway'] ?? 'PAYMENT').toString().toUpperCase(),
      status: (json['status'] ?? 'SUCCESS').toString().toUpperCase(),
      paidAt: DateTime.tryParse((json['paidAt'] ?? json['createdAt'] ?? '').toString()),
      receiptNo: json['receiptNo']?.toString(),
    );
  }

  factory FeePaymentRecord.fromAllocation(Map<String, dynamic> json) {
    final receipt = json['receipt'] is Map
        ? Map<String, dynamic>.from(json['receipt'])
        : <String, dynamic>{};
    return FeePaymentRecord(
      id: (json['id'] ?? '').toString(),
      paymentTransactionId: json['paymentTransactionId']?.toString(),
      amountPaid: double.tryParse((json['allocatedAmount'] ?? '0').toString()) ?? 0,
      gateway: (receipt['paymentMethod'] ?? 'PAYMENT').toString().toUpperCase(),
      status: (receipt['status'] ?? 'UNKNOWN').toString().toUpperCase(),
      paidAt: DateTime.tryParse((receipt['paidAt'] ?? '').toString()),
      receiptNo: receipt['receiptNo']?.toString(),
    );
  }

  bool get isConfirmed => status == 'SUCCESS' || status == 'COMPLETED';
  bool get isPendingClearance => status == 'PENDING_CLEARANCE';
}

class FeeInvoice {
  final String id;
  final String studentId;
  final String title;
  final String studentName;
  final String admissionNumber;
  final double amount;
  final double amountPaid;
  final double remainingAmount;
  final String status;
  final String? receiptNumber;
  final DateTime? dueDate;
  final List<FeePaymentRecord> payments;

  const FeeInvoice({
    required this.id,
    required this.studentId,
    required this.title,
    required this.studentName,
    required this.admissionNumber,
    required this.amount,
    required this.amountPaid,
    required this.remainingAmount,
    required this.status,
    required this.payments,
    this.receiptNumber,
    this.dueDate,
  });

  factory FeeInvoice.fromJson(Map<String, dynamic> json) {
    final student = json['student'] is Map
        ? Map<String, dynamic>.from(json['student'])
        : <String, dynamic>{};
    final rawAllocations = json['allocations'] is List
        ? json['allocations'] as List
        : const [];
    final rawTransactions = json['transactions'] is List
        ? json['transactions'] as List
        : const [];
    final allocatedTransactionIds = <String>{};
    final payments = <FeePaymentRecord>[];

    // Allocations are invoice-specific. This matters when one counter payment
    // is spread across several invoices but has a single parent transaction.
    for (final raw in rawAllocations.whereType<Map>()) {
      final allocation = Map<String, dynamic>.from(raw);
      final transactionId = allocation['paymentTransactionId']?.toString();
      if (transactionId != null && transactionId.isNotEmpty) {
        allocatedTransactionIds.add(transactionId);
      }
      final receipt = allocation['receipt'] is Map
          ? Map<String, dynamic>.from(allocation['receipt'])
          : <String, dynamic>{};
      final receiptStatus = (receipt['status'] ?? '').toString().toUpperCase();
      final isCancelled = receipt['isCancelled'] == true;
      if (isCancelled || !['COMPLETED', 'PENDING_CLEARANCE'].contains(receiptStatus)) {
        continue;
      }
      payments.add(FeePaymentRecord.fromAllocation(allocation));
    }

    // Online transactions normally attach directly to one invoice and may
    // not have a PaymentAllocation row. Include those as a fallback, while
    // skipping any transaction already represented by its invoice allocation.
    for (final raw in rawTransactions.whereType<Map>()) {
      final transaction = Map<String, dynamic>.from(raw);
      final transactionId = (transaction['id'] ?? '').toString();
      if (transactionId.isNotEmpty && allocatedTransactionIds.contains(transactionId)) {
        continue;
      }
      payments.add(FeePaymentRecord.fromTransaction(transaction));
    }

    payments.sort((a, b) {
      if (a.paidAt == null && b.paidAt == null) return 0;
      if (a.paidAt == null) return 1;
      if (b.paidAt == null) return -1;
      return b.paidAt!.compareTo(a.paidAt!);
    });

    double number(dynamic value) =>
        double.tryParse((value ?? '0').toString()) ?? 0;

    return FeeInvoice(
      id: (json['id'] ?? '').toString(),
      studentId: (student['id'] ?? json['studentId'] ?? '').toString(),
      title: (json['type'] ?? json['title'] ?? json['feeHead'] ?? 'School fee').toString(),
      studentName: (student['name'] ?? '').toString(),
      admissionNumber: (student['admissionNo'] ?? '').toString(),
      amount: number(json['amount']),
      amountPaid: number(json['amountPaid']),
      remainingAmount: number(json['remainingAmount'] ?? json['amount']),
      status: (json['status'] ?? 'UNKNOWN').toString().toUpperCase(),
      receiptNumber: json['receiptNo']?.toString(),
      dueDate: DateTime.tryParse((json['dueDate'] ?? '').toString()),
      payments: payments,
    );
  }
}
