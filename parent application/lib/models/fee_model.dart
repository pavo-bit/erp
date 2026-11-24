class FeeInvoice {
  final String id;
  final String title;
  final double amount;
  final double paidAmount;
  final String status; // PAID, PENDING, OVERDUE, PARTIAL
  final DateTime dueDate;
  final String? receiptNumber;

  FeeInvoice({
    required this.id,
    required this.title,
    required this.amount,
    required this.paidAmount,
    required this.status,
    required this.dueDate,
    this.receiptNumber,
  });

  bool get isPaid => status == 'PAID' || paidAmount >= amount;
  double get remainingDue => (amount - paidAmount).clamp(0, double.infinity);

  factory FeeInvoice.fromJson(Map<String, dynamic> json) {
    return FeeInvoice(
      id: json['id'] ?? '',
      title: json['title'] ?? json['feeHead'] ?? 'Tuition Fee',
      amount: (json['amount'] as num?)?.toDouble() ?? 0.0,
      paidAmount: (json['paidAmount'] as num?)?.toDouble() ?? 0.0,
      status: json['status'] ?? 'PENDING',
      dueDate: DateTime.tryParse(json['dueDate'] ?? '') ?? DateTime.now(),
      receiptNumber: json['receiptNumber'],
    );
  }
}
