// This is a basic Flutter widget test.
//
// To perform an interaction with a widget in your test, use the WidgetTester
// utility in the flutter_test package. For example, you can send tap and scroll
// gestures. You can also use WidgetTester to find child widgets in the widget
// tree, read text, and verify that the values of widget properties are correct.

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:ssvm_parent_app/main.dart';

void main() {
  testWidgets('SSVMParentApp renders bootstrap splash', (WidgetTester tester) async {
    await tester.pumpWidget(const SSVMParentApp());
    expect(find.byType(MaterialApp), findsOneWidget);
    // Advance past the 1350ms minimum splash timer so no pending timers remain.
    await tester.pump(const Duration(milliseconds: 1400));
  });
}
