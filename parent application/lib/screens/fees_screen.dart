import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../core/services/api_service.dart';
import '../core/theme/app_theme.dart';
import '../models/student_model.dart';
import '../models/fee_invoice.dart';
import '../widgets/parent_components.dart';

class FeesScreen extends StatefulWidget {
  final StudentModel? selectedStudent;
  const FeesScreen({super.key, this.selectedStudent});
  @override
  State<FeesScreen> createState() => _FeesScreenState();
}

class _FeesScreenState extends State<FeesScreen> {
  late Future<List<FeeInvoice>> _future;
  @override
  void initState() { super.initState(); _future = _load(); }
  @override
  void didUpdateWidget(covariant FeesScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.selectedStudent?.id != widget.selectedStudent?.id) _future = _load();
  }

  Future<List<FeeInvoice>> _load() async {
    final result = await ApiService.get('/guardians/me/fees');
    dynamic items = result;
    if (items is Map && items['data'] is List) items = items['data'];
    if (items is! List) return [];
    return items.whereType<Map>().map((e) => FeeInvoice.fromJson(Map<String, dynamic>.from(e))).toList();
  }

  @override
  Widget build(BuildContext context) => RefreshIndicator(
    color: AppTheme.forest,
    onRefresh: () async { setState(() => _future = _load()); await _future; },
    child: FutureBuilder<List<FeeInvoice>>(
      future: _future,
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) return const LoadingState();
        if (snapshot.hasError) return ListView(children: [
          ErrorState(message: snapshot.error is ApiException ? (snapshot.error as ApiException).message : 'Fee information could not be loaded.',
            onRetry: () => setState(() => _future = _load())),
        ]);
        final all = snapshot.data ?? [];
        final student = widget.selectedStudent;
        final invoices = student == null ? all : all.where((fee) =>
          fee.studentId == student.id).toList();
        final pending = invoices.where((fee) => !['PAID', 'CANCELLED'].contains(fee.status)).toList();
        final outstanding = pending.fold<double>(0, (sum, fee) => sum + fee.remainingAmount);
        final paid = invoices.fold<double>(0, (sum, fee) {
          if (fee.payments.isEmpty) return sum + fee.amountPaid;
          final confirmed = fee.payments.where((payment) => payment.isConfirmed)
              .fold<double>(0, (value, payment) => value + payment.amountPaid);
          return sum + confirmed;
        });
        final pendingClearance = invoices.fold<double>(0, (sum, fee) =>
          sum + fee.payments.where((payment) => payment.isPendingClearance)
            .fold<double>(0, (value, payment) => value + payment.amountPaid));
        return ListView(padding: const EdgeInsets.all(18), children: [
          const Text('Fees & payments', style: TextStyle(fontSize: 23, color: AppTheme.forestDeep, fontWeight: FontWeight.w900)),
          const SizedBox(height: 5),
          Text(student == null ? 'Guardian fee overview' : student.fullName,
            style: const TextStyle(color: AppTheme.secondaryInk, fontSize: 11)),
          const SizedBox(height: 18),
          ParentCard(color: outstanding > 0 ? AppTheme.amberSoft : AppTheme.greenSoft, child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(outstanding > 0 ? 'OUTSTANDING BALANCE' : 'NO OUTSTANDING BALANCE REPORTED',
              style: TextStyle(color: outstanding > 0 ? AppTheme.amber : AppTheme.green, fontSize: 10, letterSpacing: .7, fontWeight: FontWeight.w900)),
            const SizedBox(height: 8),
            Text('₹${outstanding.toStringAsFixed(2)}',
              style: TextStyle(color: outstanding > 0 ? AppTheme.ink : AppTheme.green, fontSize: 29, fontWeight: FontWeight.w900, letterSpacing: -1)),
            const SizedBox(height: 5),
            Text('Confirmed paid: ₹${paid.toStringAsFixed(2)}  ·  ${pending.length} pending item(s)',
              style: const TextStyle(color: AppTheme.secondaryInk, fontSize: 11)),
            if (pendingClearance > 0) ...[
              const SizedBox(height: 5),
              Text('Awaiting cheque clearance: ₹${pendingClearance.toStringAsFixed(2)}',
                style: const TextStyle(color: AppTheme.amber, fontSize: 10, fontWeight: FontWeight.w700)),
            ],
          ])),
          const SizedBox(height: 18),
          const SectionHeading('Invoices & receipts'),
          if (invoices.isEmpty)
            const EmptyState(icon: Icons.receipt_long_outlined, title: 'No fee records found',
              message: 'No invoices were returned for this parent or selected child.')
          else
            ...invoices.map((fee) {
              final statusColor = fee.status == 'PAID' ? AppTheme.green : fee.status == 'OVERDUE' ? AppTheme.coral : AppTheme.amber;
              final statusTint = fee.status == 'PAID' ? AppTheme.greenSoft : fee.status == 'OVERDUE' ? AppTheme.coralSoft : AppTheme.amberSoft;
              final confirmedPaid = fee.payments.isEmpty
                  ? fee.amountPaid
                  : fee.payments.where((payment) => payment.isConfirmed)
                      .fold<double>(0, (sum, payment) => sum + payment.amountPaid);
              final pendingForInvoice = fee.payments.where((payment) => payment.isPendingClearance)
                  .fold<double>(0, (sum, payment) => sum + payment.amountPaid);
              return Padding(padding: const EdgeInsets.only(bottom: 10), child: ParentCard(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Expanded(child: Text(fee.title, style: const TextStyle(color: AppTheme.ink, fontSize: 13, fontWeight: FontWeight.w800))),
                  StatusPill(fee.status, color: statusColor, background: statusTint),
                ]),
                const SizedBox(height: 8),
                Row(children: [
                  Expanded(child: Text(fee.studentName, style: const TextStyle(color: AppTheme.secondaryInk, fontSize: 10))),
                  Text('₹${fee.amount.toStringAsFixed(2)}', style: const TextStyle(color: AppTheme.ink, fontSize: 15, fontWeight: FontWeight.w900)),
                ]),
                const SizedBox(height: 8),
                Row(children: [
                  Icon(Icons.event_outlined, size: 14, color: AppTheme.mutedInk), const SizedBox(width: 5),
                  Expanded(child: Text(fee.dueDate == null ? 'Due date not provided' : 'Due ${DateFormat('d MMM yyyy').format(fee.dueDate!)}',
                    style: const TextStyle(color: AppTheme.secondaryInk, fontSize: 10))),
                  if (fee.remainingAmount > 0) Text('₹${fee.remainingAmount.toStringAsFixed(2)} due',
                    style: const TextStyle(color: AppTheme.amber, fontSize: 10, fontWeight: FontWeight.w800)),
                ]),
                if (confirmedPaid > 0 || pendingForInvoice > 0 || (fee.receiptNumber ?? '').isNotEmpty) ...[
                  const SizedBox(height: 8),
                  Row(children: [
                    Icon(pendingForInvoice > 0 ? Icons.schedule_rounded : Icons.check_circle_outline_rounded,
                      size: 14, color: pendingForInvoice > 0 ? AppTheme.amber : AppTheme.green),
                    const SizedBox(width: 5),
                    Expanded(child: Text('Confirmed paid: ₹${confirmedPaid.toStringAsFixed(2)}',
                      style: const TextStyle(color: AppTheme.green, fontSize: 10, fontWeight: FontWeight.w700))),
                    if ((fee.receiptNumber ?? '').isNotEmpty)
                      Text('Receipt ${fee.receiptNumber}',
                        style: const TextStyle(color: AppTheme.secondaryInk, fontSize: 9, fontWeight: FontWeight.w700)),
                  ]),
                  if (pendingForInvoice > 0) ...[
                    const SizedBox(height: 4),
                    Text('₹${pendingForInvoice.toStringAsFixed(2)} pending cheque clearance',
                      style: const TextStyle(color: AppTheme.amber, fontSize: 10, fontWeight: FontWeight.w700)),
                  ],
                ],
                if (fee.payments.isNotEmpty) ...[
                  const Divider(height: 22),
                  Row(children: [
                    const Expanded(child: Text('Payment history',
                      style: TextStyle(color: AppTheme.ink, fontSize: 11, fontWeight: FontWeight.w800))),
                    StatusPill('${fee.payments.length} record(s)',
                      color: AppTheme.blue, background: AppTheme.blueSoft),
                  ]),
                  const SizedBox(height: 8),
                  ...fee.payments.map((payment) {
                    final pending = payment.isPendingClearance;
                    final paymentColor = pending ? AppTheme.amber : AppTheme.green;
                    final paymentTint = pending ? AppTheme.amberSoft : AppTheme.greenSoft;
                    return Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: Row(children: [
                        Icon(pending ? Icons.hourglass_top_rounded : Icons.receipt_long_outlined,
                          color: paymentColor, size: 17),
                        const SizedBox(width: 8),
                        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text(payment.receiptNo == null || payment.receiptNo!.isEmpty
                              ? (pending ? 'Pending clearance' : 'Payment confirmed')
                              : 'Receipt ${payment.receiptNo}',
                            style: const TextStyle(color: AppTheme.ink, fontSize: 10, fontWeight: FontWeight.w800)),
                          Text([
                            payment.gateway,
                            if (payment.paidAt != null) DateFormat('d MMM yyyy, h:mm a').format(payment.paidAt!),
                          ].join(' · '),
                            style: const TextStyle(color: AppTheme.secondaryInk, fontSize: 9)),
                        ])),
                        Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                          Text('₹${payment.amountPaid.toStringAsFixed(2)}',
                            style: TextStyle(color: paymentColor, fontSize: 11, fontWeight: FontWeight.w900)),
                          StatusPill(pending ? 'PENDING' : 'CONFIRMED',
                            color: paymentColor, background: paymentTint),
                        ]),
                      ]),
                    );
                  }),
                ],
              ])));
            }),
          const SizedBox(height: 12),
          ParentCard(color: AppTheme.blueSoft, child: const Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Icon(Icons.info_outline_rounded, color: AppTheme.blue, size: 18), SizedBox(width: 10),
            Expanded(child: Text('This screen shows guardian invoices, successful payment history and receipt references from the ERP ledger. Receipt references are displayed as records; the backend does not currently expose a parent-safe PDF download. The approved Android payment-channel policy is still open, so payments are not initiated from this app yet.',
              style: TextStyle(color: AppTheme.secondaryInk, fontSize: 11, height: 1.45))),
          ])),
        ]);
      },
    ),
  );
}
