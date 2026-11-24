class FeeInvoice {
  final String id;
  final String studentId;
  final String title;
  final String studentName;
  final String admissionNumber;
  final double amount;
  final double remainingAmount;
  final String status;
  final DateTime? dueDate;

  const FeeInvoice({
    required this.id, required this.studentId, required this.title, required this.studentName,
    required this.admissionNumber, required this.amount, required this.remainingAmount,
    required this.status, this.dueDate,
  });

  factory FeeInvoice.fromJson(Map<String, dynamic> json) {
    final student = json['student'] is Map ? Map<String, dynamic>.from(json['student']) : <String, dynamic>{};
    double number(dynamic value) => double.tryParse((value ?? '0').toString()) ?? 0;
    return FeeInvoice(
      id: (json['id'] ?? '').toString(),
      studentId: (student['id'] ?? json['studentId'] ?? '').toString(),
      title: (json['type'] ?? json['title'] ?? json['feeHead'] ?? 'School fee').toString(),
      studentName: (student['name'] ?? '').toString(),
      admissionNumber: (student['admissionNo'] ?? '').toString(),
      amount: number(json['amount']),
      remainingAmount: number(json['remainingAmount'] ?? json['amount']),
      status: (json['status'] ?? 'UNKNOWN').toString().toUpperCase(),
      dueDate: DateTime.tryParse((json['dueDate'] ?? '').toString()),
    );
  }
}
