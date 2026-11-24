import 'package:flutter/material.dart';
import '../core/services/api_service.dart';
import '../core/theme/app_theme.dart';

class LoginScreen extends StatefulWidget {
  final Future<void> Function(Map<String, dynamic> profile) onAuthenticated;
  const LoginScreen({super.key, required this.onAuthenticated});
  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _identifier = TextEditingController();
  final _password = TextEditingController();
  final _code = TextEditingController();
  bool _obscure = true;
  bool _loading = false;
  bool _twoFactor = false;
  String? _pendingToken;
  String? _error;

  @override
  void dispose() { _identifier.dispose(); _password.dispose(); _code.dispose(); super.dispose(); }

  String? _validateIdentifier(String value) {
    final trimmed = value.trim();
    if (trimmed.contains('@')) {
      return RegExp(r'^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$').hasMatch(trimmed)
          ? null : 'Enter a valid email address.';
    }
    final digits = trimmed.replaceAll(RegExp(r'\\D'), '');
    final phone = digits.length == 10 ? digits :
        digits.length == 12 && digits.startsWith('91') ? digits.substring(2) :
        digits.length == 11 && digits.startsWith('0') ? digits.substring(1) : '';
    return RegExp(r'^[6-9]\\d{9}$').hasMatch(phone)
        ? null : 'Enter your registered 10-digit Indian mobile number.';
  }

  Future<void> _submit() async {
    FocusScope.of(context).unfocus();
    setState(() => _error = null);
    if (!_twoFactor) {
      final invalid = _validateIdentifier(_identifier.text);
      if (invalid != null) { setState(() => _error = invalid); return; }
      if (_password.text.isEmpty) { setState(() => _error = 'Enter your password.'); return; }
    } else if (_code.text.trim().length < 6) {
      setState(() => _error = 'Enter your authenticator or recovery code.'); return;
    }

    setState(() => _loading = true);
    try {
      Map<String, dynamic> data;
      if (_twoFactor) {
        data = await ApiService.verifyTwoFactor(pendingToken: _pendingToken!, code: _code.text.trim());
      } else {
        data = await ApiService.login(_identifier.text.trim(), _password.text);
        if (data['requires2FA'] == true) {
          final pending = data['pendingToken']?.toString();
          if (pending == null || pending.isEmpty) throw const ApiException('The server did not return a verification session.');
          setState(() { _twoFactor = true; _pendingToken = pending; _loading = false; });
          return;
        }
      }
      final profile = Map<String, dynamic>.from(await ApiService.get('/auth/me') as Map);
      if (profile['role'] != 'PARENT') {
        await ApiService.logout();
        throw const ApiException('This account is not authorised for the Parent App.');
      }
      await widget.onAuthenticated(profile);
    } catch (error) {
      if (mounted) setState(() => _error = error is ApiException ? error.message : 'Unable to sign in. Please try again.');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _back() => setState(() { _twoFactor = false; _pendingToken = null; _code.clear(); _error = null; });

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: AppTheme.ivory,
    body: SafeArea(child: Center(child: SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(24, 24, 24, 34),
      child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 440),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            Container(width: 48, height: 48,
              decoration: BoxDecoration(color: AppTheme.forest, borderRadius: BorderRadius.circular(16)),
              child: const Center(child: Text('SS', style: TextStyle(
                color: Colors.white, fontWeight: FontWeight.w900, fontSize: 17, letterSpacing: -1)))),
            const SizedBox(width: 12),
            const Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('SSVM Family', style: TextStyle(color: AppTheme.ink, fontSize: 16, fontWeight: FontWeight.w800)),
              Text('PARENT APPLICATION', style: TextStyle(color: AppTheme.secondaryInk, fontSize: 9, letterSpacing: 1.5, fontWeight: FontWeight.w700)),
            ]),
            const Spacer(), const Icon(Icons.verified_user_outlined, color: AppTheme.green),
          ]),
          const SizedBox(height: 46),
          Container(width: 54, height: 54,
            decoration: BoxDecoration(color: AppTheme.sage, borderRadius: BorderRadius.circular(18)),
            child: Icon(_twoFactor ? Icons.shield_outlined : Icons.family_restroom_rounded, color: AppTheme.forest, size: 27)),
          const SizedBox(height: 21),
          Text(_twoFactor ? 'Verify it’s you.' : 'Welcome back.',
            style: const TextStyle(fontSize: 32, height: 1.1, fontWeight: FontWeight.w800, letterSpacing: -1.2, color: AppTheme.forestDeep)),
          const SizedBox(height: 10),
          Text(_twoFactor
              ? 'Enter the code from your authenticator app or a saved recovery code.'
              : 'Stay connected to your children’s learning, wellbeing and school journey.',
            style: const TextStyle(fontSize: 14, height: 1.55, color: AppTheme.secondaryInk)),
          const SizedBox(height: 30),
          if (_error != null) ...[
            Container(padding: const EdgeInsets.all(13),
              decoration: BoxDecoration(color: AppTheme.coralSoft, borderRadius: BorderRadius.circular(14),
                border: Border.all(color: AppTheme.coral.withOpacity(.18))),
              child: Row(children: [
                const Icon(Icons.error_outline, color: AppTheme.coral, size: 19),
                const SizedBox(width: 9),
                Expanded(child: Text(_error!, style: const TextStyle(color: AppTheme.coral, fontSize: 12, height: 1.4))),
              ])),
            const SizedBox(height: 18),
          ],
          if (!_twoFactor) ...[
            const _FieldLabel('Registered mobile number or email'),
            TextField(controller: _identifier, keyboardType: TextInputType.emailAddress,
              textInputAction: TextInputAction.next, autocorrect: false,
              decoration: const InputDecoration(prefixIcon: Icon(Icons.phone_iphone_rounded),
                hintText: '+91 98765 43210 or parent@email.com')),
            const SizedBox(height: 19),
            const _FieldLabel('Password'),
            TextField(controller: _password, obscureText: _obscure, onSubmitted: (_) => _submit(),
              decoration: InputDecoration(prefixIcon: const Icon(Icons.lock_outline_rounded),
                hintText: 'Enter your password',
                suffixIcon: IconButton(onPressed: () => setState(() => _obscure = !_obscure),
                  icon: Icon(_obscure ? Icons.visibility_outlined : Icons.visibility_off_outlined)))),
            const SizedBox(height: 26),
          ] else ...[
            Row(children: [
              IconButton(onPressed: _back, icon: const Icon(Icons.arrow_back_rounded)),
              const Text('Back to sign in', style: TextStyle(color: AppTheme.secondaryInk, fontWeight: FontWeight.w600)),
            ]),
            const _FieldLabel('Authenticator / recovery code'),
            TextField(controller: _code, autofocus: true, keyboardType: TextInputType.number,
              textInputAction: TextInputAction.done, onSubmitted: (_) => _submit(),
              decoration: const InputDecoration(prefixIcon: Icon(Icons.password_rounded), hintText: 'Enter verification code')),
            const SizedBox(height: 26),
          ],
          SizedBox(height: 54, child: ElevatedButton(
            onPressed: _loading ? null : _submit,
            child: _loading
                ? const SizedBox(width: 21, height: 21, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                : Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                    Text(_twoFactor ? 'Verify and continue' : 'Continue to family dashboard'),
                    const SizedBox(width: 9), const Icon(Icons.arrow_forward_rounded, size: 18),
                  ]),
          )),
          const SizedBox(height: 24),
          const Row(children: [
            Expanded(child: Divider()),
            Padding(padding: EdgeInsets.symmetric(horizontal: 12),
              child: Text('YOUR FAMILY, CONNECTED', style: TextStyle(fontSize: 9, letterSpacing: 1.4, color: AppTheme.mutedInk, fontWeight: FontWeight.w700))),
            Expanded(child: Divider()),
          ]),
          const SizedBox(height: 17),
          const Row(children: [
            Expanded(child: _TrustItem(icon: Icons.calendar_month_outlined, label: 'Attendance')),
            Expanded(child: _TrustItem(icon: Icons.auto_stories_outlined, label: 'Academics')),
            Expanded(child: _TrustItem(icon: Icons.account_balance_wallet_outlined, label: 'Fees')),
          ]),
          const SizedBox(height: 28),
          const Text('Having trouble signing in? Contact your school office to confirm your registered number or request a secure password setup.',
            textAlign: TextAlign.center, style: TextStyle(color: AppTheme.mutedInk, height: 1.5, fontSize: 11)),
        ]),
      ),
    ))),
  );
}

class _FieldLabel extends StatelessWidget {
  final String label;
  const _FieldLabel(this.label);
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: 8),
    child: Text(label, style: const TextStyle(fontSize: 12, color: AppTheme.ink, fontWeight: FontWeight.w700)),
  );
}

class _TrustItem extends StatelessWidget {
  final IconData icon;
  final String label;
  const _TrustItem({required this.icon, required this.label});
  @override
  Widget build(BuildContext context) => Column(children: [
    Icon(icon, size: 20, color: AppTheme.secondaryInk),
    const SizedBox(height: 7),
    Text(label, style: const TextStyle(fontSize: 10, color: AppTheme.secondaryInk, fontWeight: FontWeight.w600)),
  ]);
}
