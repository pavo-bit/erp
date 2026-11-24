import 'package:flutter_test/flutter_test.dart';
import 'package:ssvm_parent_app/models/dashboard_summary.dart';
import 'package:ssvm_parent_app/models/fee_invoice.dart';
import 'package:ssvm_parent_app/models/student_model.dart';
import 'package:ssvm_parent_app/models/user_model.dart';

void main() {
  group('Parent family data models', () {
    test('StudentModel keeps canonical student identity and class context', () {
      final student = StudentModel.fromJson({
        'id': 'student-001',
        'name': 'Aarav Sharma',
        'rollNo': '18',
        'admissionNo': 'SSVM-2026-001',
        'sectionRef': {
          'name': 'A',
          'class': {'name': '8'},
        },
      });

      expect(student.id, 'student-001');
      expect(student.fullName, 'Aarav Sharma');
      expect(student.admissionNumber, 'SSVM-2026-001');
      expect(student.classLabel, 'Class 8 · A');
    });

    test('FeeInvoice exposes student ID for child-specific ledger filtering', () {
      final invoice = FeeInvoice.fromJson({
        'id': 'invoice-001',
        'amount': 1500,
        'remainingAmount': 500,
        'status': 'PARTIAL',
        'amountPaid': 1000,
        'dueDate': '2026-12-10T00:00:00.000Z',
        'transactions': [
          {
            'id': 'payment-001',
            'amountPaid': 1000,
            'gateway': 'RAZORPAY',
            'status': 'SUCCESS',
            'paidAt': '2026-11-20T10:30:00.000Z',
            'receiptNo': 'REC-2026-000123',
          },
        ],
        'student': {
          'id': 'student-001',
          'name': 'Aarav Sharma',
          'admissionNo': 'SSVM-2026-001',
        },
      });

      expect(invoice.studentId, 'student-001');
      expect(invoice.studentName, 'Aarav Sharma');
      expect(invoice.amount, 1500);
      expect(invoice.amountPaid, 1000);
      expect(invoice.remainingAmount, 500);
      expect(invoice.status, 'PARTIAL');
      expect(invoice.payments, hasLength(1));
      expect(invoice.payments.single.receiptNo, 'REC-2026-000123');
      expect(invoice.payments.single.amountPaid, 1000);
      expect(invoice.payments.single.gateway, 'RAZORPAY');
      expect(invoice.dueDate, DateTime.parse('2026-12-10T00:00:00.000Z'));
    });

    test('FeeInvoice uses invoice-specific counter allocations without double-counting', () {
      final invoice = FeeInvoice.fromJson({
        'id': 'invoice-shared',
        'studentId': 'student-001',
        'amount': 2000,
        'amountPaid': 1800,
        'remainingAmount': 200,
        'status': 'PARTIAL',
        'transactions': [
          {
            'id': 'cash-transaction',
            'amountPaid': 1500,
            'gateway': 'CASH',
            'status': 'SUCCESS',
            'paidAt': '2026-11-20T10:30:00.000Z',
            'receiptNo': 'REC-2026-000123',
          },
          {
            'id': 'online-transaction',
            'amountPaid': 1000,
            'gateway': 'RAZORPAY',
            'status': 'SUCCESS',
            'paidAt': '2026-11-21T10:30:00.000Z',
            'receiptNo': 'REC-2026-000124',
          },
          {
            'id': 'cancelled-transaction',
            'amountPaid': 300,
            'gateway': 'CASH',
            'status': 'SUCCESS',
            'receiptNo': 'REC-2026-000125',
          },
        ],
        'allocations': [
          {
            'id': 'allocation-cash',
            'paymentTransactionId': 'cash-transaction',
            'allocatedAmount': 500,
            'receipt': {
              'receiptNo': 'REC-2026-000123',
              'paymentMethod': 'CASH',
              'paidAt': '2026-11-20T10:30:00.000Z',
              'status': 'COMPLETED',
              'isCancelled': false,
            },
          },
          {
            'id': 'allocation-pending',
            'paymentTransactionId': 'cheque-transaction',
            'allocatedAmount': 300,
            'receipt': {
              'receiptNo': 'REC-2026-000126',
              'paymentMethod': 'CHEQUE',
              'paidAt': '2026-11-22T10:30:00.000Z',
              'status': 'PENDING_CLEARANCE',
              'isCancelled': false,
            },
          },
          {
            'id': 'allocation-cancelled',
            'paymentTransactionId': 'cancelled-transaction',
            'allocatedAmount': 300,
            'receipt': {
              'receiptNo': 'REC-2026-000125',
              'paymentMethod': 'CASH',
              'paidAt': '2026-11-19T10:30:00.000Z',
              'status': 'CANCELLED',
              'isCancelled': true,
            },
          },
        ],
      });

      expect(invoice.payments, hasLength(3));
      final confirmed = invoice.payments.where((item) => item.isConfirmed)
          .fold<double>(0, (sum, item) => sum + item.amountPaid);
      final pending = invoice.payments.where((item) => item.isPendingClearance)
          .fold<double>(0, (sum, item) => sum + item.amountPaid);
      expect(confirmed, 1500);
      expect(pending, 300);
      expect(invoice.payments.any((item) => item.receiptNo == 'REC-2026-000125'), isFalse);
      expect(invoice.payments.any((item) => item.amountPaid == 500 && item.gateway == 'CASH'), isTrue);
      expect(invoice.payments.any((item) => item.amountPaid == 300 && item.isPendingClearance), isTrue);
    });

    test('DashboardSummary parses only supplied backend values', () {
      final summary = DashboardSummary.fromJson({
        'student': {'name': 'Aarav Sharma'},
        'attendanceRate': 94.5,
        'pendingFees': 1200,
        'pendingAssignmentsCount': 2,
        'latestResult': {'score': 88, 'examTitle': 'Term 1'},
        'recentAttendances': [
          {'status': 'PRESENT'},
        ],
        'upcomingDues': [
          {'id': 'invoice-001'},
        ],
      });

      expect(summary.childName, 'Aarav Sharma');
      expect(summary.attendanceRate, 94.5);
      expect(summary.pendingFees, 1200);
      expect(summary.pendingAssignments, 2);
      expect(summary.latestResult?['examTitle'], 'Term 1');
      expect(summary.recentAttendance, hasLength(1));
      expect(summary.upcomingDues, hasLength(1));
    });

    test('ParentUser accepts verified linked children without inventing children', () {
      final child = StudentModel.fromJson({
        'id': 'student-001',
        'name': 'Aarav Sharma',
        'rollNo': '18',
      });
      final parent = ParentUser.fromJson(
        {
          'id': 'parent-001',
          'name': 'Parent Account',
          'email': 'parent@example.test',
          'role': 'PARENT',
          'guardian': {'primaryRelation': 'MOTHER'},
        },
        linkedStudents: [child],
      );

      expect(parent.role, 'PARENT');
      expect(parent.students, hasLength(1));
      expect(parent.students.single.id, child.id);

      final unlinked = ParentUser.fromJson({
        'id': 'parent-002',
        'name': 'Unlinked Parent',
        'role': 'PARENT',
        'guardian': {},
      });
      expect(unlinked.students, isEmpty);
    });
  });
}
