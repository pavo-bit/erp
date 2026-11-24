class FeePaymentRecord {
  final String id;
  final double amountPaid;
  final String gateway;
  final DateTime? paidAt;
  final String? receiptNo;

  const FeePaymentRecord({
    required this.id,
    required this.amountPaid,
    required this.gateway,
    this.paidAt,
    this.receiptNo,
  });

  factory FeePaymentRecord.fromJson(Map<String, dynamic> json) {
    return FeePaymentRecord(
      id: (json['id'] ?? '').toString(),
      amountPaid: double.tryParse((json['amountPaid'] ?? '0').toString()) ?? 0,
      gateway: (json['gateway'] ?? 'PAYMENT').toString().toUpperCase(),
      paidAt: DateTime.tryParse((json['paidAt'] ?? json['createdAt'] ?? '').toString()),
      receiptNo: json['receiptNo']?.toString(),
    );
  }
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
    final rawPayments = json['transactions'] is List
        ? json['transactions'] as List
        : const [];
    final payments = rawPayments
        .whereType<Map>()
        .map((item) => FeePaymentRecord.fromJson(Map<String, dynamic>.from(item)))
        .toList();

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
