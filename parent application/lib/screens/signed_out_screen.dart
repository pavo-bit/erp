import 'package:flutter/material.dart';
import '../core/theme/app_theme.dart';

class SignedOutScreen extends StatelessWidget {
  final VoidCallback onSignIn;
  const SignedOutScreen({super.key, required this.onSignIn});

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: AppTheme.ivory,
    body: SafeArea(child: Center(child: Padding(
      padding: const EdgeInsets.all(30),
      child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
        Container(width: 86, height: 86,
          decoration: const BoxDecoration(color: AppTheme.sage, shape: BoxShape.circle),
          child: const Icon(Icons.check_rounded, color: AppTheme.forest, size: 42)),
        const SizedBox(height: 24),
        const Text('You’re signed out', style: TextStyle(
          fontSize: 27, fontWeight: FontWeight.w800, color: AppTheme.ink)),
        const SizedBox(height: 10),
        const Text('Your SSVM Family session has ended. Your account has been signed out on this device.',
          textAlign: TextAlign.center, style: TextStyle(color: AppTheme.secondaryInk, height: 1.5)),
        const SizedBox(height: 28),
        SizedBox(width: double.infinity, child: ElevatedButton(
          onPressed: onSignIn, child: const Text('Sign in again'))),
        const SizedBox(height: 16),
        const Text('Thank you for staying connected with SSVM.',
          style: TextStyle(fontSize: 12, color: AppTheme.mutedInk)),
      ]),
    ))),
  );
}
