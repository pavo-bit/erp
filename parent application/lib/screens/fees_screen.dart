import 'package:flutter/material.dart';
import '../core/theme/app_theme.dart';
import '../models/student_model.dart';

class FeesScreen extends StatelessWidget {
  final StudentModel student;

  const FeesScreen({super.key, required this.student});

  @override
  Widget build(BuildContext context) {
    final hasDues = student.totalFeesPending > 0;

    return Scaffold(
      appBar: AppBar(
        title: Text('${student.fullName}\'s Fee Ledger'),
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Outstanding balance banner
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                color: hasDues ? AppTheme.primaryOrangeSoft : const Color(0xFFECFDF5),
                borderRadius: BorderRadius.circular(16),
                border: Border.all(
                  color: hasDues ? AppTheme.primaryOrange.withOpacity(0.3) : const Color(0xFFA7F3D0),
                ),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    hasDues ? 'OUTSTANDING DUES' : 'ALL DUES SETTLED',
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                      color: hasDues ? AppTheme.primaryOrangeDeep : const Color(0xFF047857),
                      letterSpacing: 0.5,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    hasDues ? '₹${student.totalFeesPending.toStringAsFixed(2)}' : '₹0.00',
                    style: TextStyle(
                      fontSize: 28,
                      fontWeight: FontWeight.w900,
                      color: hasDues ? AppTheme.inkPrimary : const Color(0xFF047857),
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    hasDues
                        ? 'Due date is the 10th of every calendar month.'
                        : 'No pending tuition or activity fees for this academic quarter.',
                    style: TextStyle(
                      fontSize: 13,
                      color: hasDues ? AppTheme.inkSecondary : const Color(0xFF065F46),
                    ),
                  ),
                ],
              ),
            ),

            const SizedBox(height: 24),

            const Text(
              'FEE INVOICES & RECEIPTS',
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w700,
                color: AppTheme.inkSecondary,
                letterSpacing: 0.5,
              ),
            ),
            const SizedBox(height: 12),

            _buildInvoiceItem(
              title: 'Quarter 2 Tuition Fee',
              invoiceNo: 'INV-2026-Q2-089',
              amount: '₹14,500.00',
              status: 'PAID',
              date: 'Paid on 05 Oct 2026',
              receipt: 'REC-SSVM-4412',
            ),
            _buildInvoiceItem(
              title: 'Quarter 1 Tuition Fee',
              invoiceNo: 'INV-2026-Q1-012',
              amount: '₹14,500.00',
              status: 'PAID',
              date: 'Paid on 08 Jul 2026',
              receipt: 'REC-SSVM-2981',
            ),
            _buildInvoiceItem(
              title: 'Annual Activity & Sports Fee',
              invoiceNo: 'INV-2026-ACT-004',
              amount: '₹3,200.00',
              status: 'PAID',
              date: 'Paid on 15 Jun 2026',
              receipt: 'REC-SSVM-1876',
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildInvoiceItem({
    required String title,
    required String invoiceNo,
    required String amount,
    required String status,
    required String date,
    required String receipt,
  }) {
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: AppTheme.borderLight),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(title, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: AppTheme.inkPrimary)),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                decoration: BoxDecoration(
                  color: const Color(0xFFECFDF5),
                  borderRadius: BorderRadius.circular(6),
                ),
                child: Text(status, style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: Color(0xFF047857))),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(invoiceNo, style: const TextStyle(fontSize: 12, color: AppTheme.inkSecondary)),
              Text(amount, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: AppTheme.inkPrimary)),
            ],
          ),
          const Divider(height: 20, color: AppTheme.borderLight),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(date, style: const TextStyle(fontSize: 12, color: AppTheme.inkSecondary)),
              Text('Receipt: $receipt', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: AppTheme.primaryOrange)),
            ],
          ),
        ],
      ),
    );
  }
}
