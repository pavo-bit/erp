import 'package:flutter/material.dart';
import '../../authentication/auth_models.dart';
import '../../authentication/auth_service.dart';
import '../../config/api_config.dart';
import '../../core/theme/app_theme.dart';
import '../../network/api_client.dart';

class LoginScreen extends StatefulWidget {
  final void Function(StaffUser user, List<SchoolModuleEntitlement> entitlements)
      onLoginSuccess;
  final bool? showDemoCredentials;
  final Future<LoginOutcome> Function({
    required String identifier,
    required String password,
  })? loginHandler;
  final Future<StaffUser> Function({
    required String pendingToken,
    required String code,
  })? verifyMfaHandler;
  final Future<void> Function(String email)? resetPasswordHandler;
  final Future<List<SchoolModuleEntitlement>> Function()? entitlementsLoader;

  const LoginScreen({
    super.key,
    required this.onLoginSuccess,
    this.showDemoCredentials,
    this.loginHandler,
    this.verifyMfaHandler,
    this.resetPasswordHandler,
    this.entitlementsLoader,
  });

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _formKey = GlobalKey<FormState>();
  final _identifierController = TextEditingController();
  final _passwordController = TextEditingController();
  final _mfaController = TextEditingController();

  bool _obscurePassword = true;
  bool _loading = false;
  bool _mfaStep = false;
  String? _pendingToken;
  String? _errorMessage;

  static const String _demoStaffId = 'SSVM-DEMO-STAFF-001';
  static const String _demoPassword = r'SSVM@Demo2026!';
  static const String _demoSchool = 'SSVM Demo School';

  @override
  void dispose() {
    _identifierController.dispose();
    _passwordController.dispose();
    _mfaController.dispose();
    super.dispose();
  }

  Future<void> _submitLogin() async {
    if (!(_formKey.currentState?.validate() ?? false)) {
      return;
    }
    setState(() {
      _loading = true;
      _errorMessage = null;
    });

    try {
      final loginFn = widget.loginHandler ?? AuthService.login;
      final outcome = await loginFn(
        identifier: _identifierController.text.trim(),
        password: _passwordController.text,
      );

      if (!mounted) return;

      if (outcome.requires2FA) {
        setState(() {
          _mfaStep = true;
          _pendingToken = outcome.pendingToken;
          _loading = false;
        });
        return;
      }

      final user = outcome.user;
      if (user == null) {
        throw const ApiException('Authentication succeeded without a user profile.');
      }

      final entitlements = await _safeFetchEntitlements();
      if (!mounted) return;
      setState(() => _loading = false);
      widget.onLoginSuccess(user, entitlements);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _errorMessage = e.message;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _errorMessage = 'Unable to connect to the school server. Check network and API URL.';
        _loading = false;
      });
    }
  }

  Future<void> _submitMfa() async {
    final code = _mfaController.text.trim();
    if (code.length < 6) {
      setState(() {
        _errorMessage = 'Enter the 6-digit authenticator code.';
      });
      return;
    }
    final pending = _pendingToken;
    if (pending == null || pending.isEmpty) {
      setState(() {
        _errorMessage = 'MFA session expired. Please sign in again.';
        _mfaStep = false;
      });
      return;
    }

    setState(() {
      _loading = true;
      _errorMessage = null;
    });

    try {
      final mfaFn = widget.verifyMfaHandler ?? AuthService.verifyMfa;
      final user = await mfaFn(
        pendingToken: pending,
        code: code,
      );
      final entitlements = await _safeFetchEntitlements();
      if (!mounted) return;
      setState(() => _loading = false);
      widget.onLoginSuccess(user, entitlements);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _errorMessage = e.message;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _errorMessage = 'MFA verification failed. Please try again.';
        _loading = false;
      });
    }
  }

  Future<List<SchoolModuleEntitlement>> _safeFetchEntitlements() async {
    try {
      final loader = widget.entitlementsLoader ?? AuthService.fetchModuleEntitlements;
      return await loader();
    } catch (_) {
      return const [];
    }
  }

  void _fillDemoCredentials() {
    setState(() {
      _identifierController.text = _demoStaffId;
      _passwordController.text = _demoPassword;
      _errorMessage = null;
    });
  }

  Future<void> _openForgotPasswordDialog() async {
    final emailController = TextEditingController();
    final sent = await showDialog<bool>(
      context: context,
      builder: (dialogContext) {
        bool submitting = false;
        String? dialogError;
        return StatefulBuilder(
          builder: (context, setDialogState) {
            return AlertDialog(
              title: const Text('Reset Staff Password'),
              content: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Enter your registered school email address. If an account exists, reset instructions will be sent.',
                    style: TextStyle(fontSize: 13, color: AppTheme.textSecondary),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: emailController,
                    keyboardType: TextInputType.emailAddress,
                    decoration: const InputDecoration(
                      labelText: 'School Email',
                      hintText: 'staff@school.edu.in',
                    ),
                  ),
                  if (dialogError != null) ...[
                    const SizedBox(height: 8),
                    Text(
                      dialogError!,
                      style: const TextStyle(color: AppTheme.danger, fontSize: 12),
                    ),
                  ],
                ],
              ),
              actions: [
                TextButton(
                  onPressed: submitting ? null : () => Navigator.of(dialogContext).pop(false),
                  child: const Text('Cancel'),
                ),
                FilledButton(
                  onPressed: submitting
                      ? null
                      : () async {
                          final email = emailController.text.trim();
                          if (!email.contains('@')) {
                            setDialogState(() {
                              dialogError = 'Enter a valid email address.';
                            });
                            return;
                          }
                          setDialogState(() {
                            submitting = true;
                            dialogError = null;
                          });
                          try {
                            final resetFn =
                                widget.resetPasswordHandler ?? AuthService.requestPasswordReset;
                            await resetFn(email);
                            if (dialogContext.mounted) {
                              Navigator.of(dialogContext).pop(true);
                            }
                          } on ApiException catch (e) {
                            setDialogState(() {
                              submitting = false;
                              dialogError = e.message;
                            });
                          }
                        },
                  child: Text(submitting ? 'Sending...' : 'Send Link'),
                ),
              ],
            );
          },
        );
      },
    );
    emailController.dispose();
    if (sent == true && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('If the email exists, password reset instructions have been sent.'),
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 440),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  _buildHeader(),
                  const SizedBox(height: 24),
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(20),
                      child: _mfaStep ? _buildMfaForm() : _buildLoginForm(),
                    ),
                  ),
                  if ((widget.showDemoCredentials ?? ApiConfig.showDemoCredentials) &&
                      !_mfaStep) ...[
                    const SizedBox(height: 16),
                    _buildDemoCard(),
                  ],
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildHeader() {
    return Column(
      children: [
        Container(
          width: 64,
          height: 64,
          decoration: BoxDecoration(
            color: AppTheme.primary,
            borderRadius: BorderRadius.circular(18),
          ),
          child: const Center(
            child: Text(
              'SSVM',
              style: TextStyle(
                color: Colors.white,
                fontWeight: FontWeight.w800,
                fontSize: 16,
                letterSpacing: 1.1,
              ),
            ),
          ),
        ),
        const SizedBox(height: 14),
        const Text(
          'SSVM ERP',
          style: TextStyle(
            fontSize: 13,
            fontWeight: FontWeight.w700,
            color: AppTheme.accent,
            letterSpacing: 1.0,
          ),
        ),
        const SizedBox(height: 4),
        const Text(
          'Staff Portal',
          style: TextStyle(
            fontSize: 26,
            fontWeight: FontWeight.w800,
            color: AppTheme.textPrimary,
          ),
        ),
        const SizedBox(height: 4),
        const Text(
          'Secure access to your school workspace',
          textAlign: TextAlign.center,
          style: TextStyle(
            fontSize: 14,
            color: AppTheme.textSecondary,
          ),
        ),
      ],
    );
  }

  Widget _buildErrorBanner() {
    if (_errorMessage == null) return const SizedBox.shrink();
    return Container(
      margin: const EdgeInsets.only(bottom: 14),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: AppTheme.danger.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: AppTheme.danger.withValues(alpha: 0.3)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Icon(Icons.error_outline, color: AppTheme.danger, size: 18),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              _errorMessage!,
              style: const TextStyle(color: AppTheme.danger, fontSize: 13),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildLoginForm() {
    return Form(
      key: _formKey,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _buildErrorBanner(),
          TextFormField(
            key: const Key('staff_identifier_field'),
            controller: _identifierController,
            enabled: !_loading,
            textInputAction: TextInputAction.next,
            decoration: const InputDecoration(
              labelText: 'Employee ID or School Email',
              hintText: 'e.g. SSVM-DEMO-STAFF-001',
              prefixIcon: Icon(Icons.badge_outlined),
            ),
            validator: (value) {
              final trimmed = value?.trim() ?? '';
              if (trimmed.isEmpty) {
                return 'Employee ID or email is required';
              }
              if (trimmed.length < 3) {
                return 'Enter a valid Employee ID or email';
              }
              return null;
            },
          ),
          const SizedBox(height: 14),
          TextFormField(
            key: const Key('staff_password_field'),
            controller: _passwordController,
            enabled: !_loading,
            obscureText: _obscurePassword,
            textInputAction: TextInputAction.done,
            onFieldSubmitted: (_) => _submitLogin(),
            decoration: InputDecoration(
              labelText: 'Password',
              prefixIcon: const Icon(Icons.lock_outline),
              suffixIcon: IconButton(
                key: const Key('password_visibility_toggle'),
                tooltip: _obscurePassword ? 'Show password' : 'Hide password',
                icon: Icon(
                  _obscurePassword ? Icons.visibility_outlined : Icons.visibility_off_outlined,
                ),
                onPressed: () {
                  setState(() {
                    _obscurePassword = !_obscurePassword;
                  });
                },
              ),
            ),
            validator: (value) {
              if ((value ?? '').isEmpty) {
                return 'Password is required';
              }
              return null;
            },
          ),
          const SizedBox(height: 8),
          Align(
            alignment: Alignment.centerRight,
            child: TextButton(
              onPressed: _loading ? null : _openForgotPasswordDialog,
              child: const Text('Forgot Password?'),
            ),
          ),
          const SizedBox(height: 8),
          ElevatedButton(
            key: const Key('sign_in_button'),
            onPressed: _loading ? null : _submitLogin,
            child: _loading
                ? const SizedBox(
                    height: 20,
                    width: 20,
                    child: CircularProgressIndicator(
                      strokeWidth: 2.2,
                      color: Colors.white,
                    ),
                  )
                : const Text('Sign In'),
          ),
        ],
      ),
    );
  }

  Widget _buildMfaForm() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const Text(
          'Two-Factor Verification',
          style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700),
        ),
        const SizedBox(height: 6),
        const Text(
          'Enter the 6-digit code from your authenticator app to complete sign-in.',
          style: TextStyle(fontSize: 13, color: AppTheme.textSecondary),
        ),
        const SizedBox(height: 16),
        _buildErrorBanner(),
        TextField(
          key: const Key('mfa_code_field'),
          controller: _mfaController,
          enabled: !_loading,
          keyboardType: TextInputType.number,
          maxLength: 6,
          decoration: const InputDecoration(
            labelText: '6-digit Authenticator Code',
            prefixIcon: Icon(Icons.verified_user_outlined),
          ),
        ),
        const SizedBox(height: 12),
        ElevatedButton(
          key: const Key('verify_mfa_button'),
          onPressed: _loading ? null : _submitMfa,
          child: _loading
              ? const SizedBox(
                  height: 20,
                  width: 20,
                  child: CircularProgressIndicator(strokeWidth: 2.2, color: Colors.white),
                )
              : const Text('Verify & Continue'),
        ),
        const SizedBox(height: 8),
        TextButton(
          onPressed: _loading
              ? null
              : () {
                  setState(() {
                    _mfaStep = false;
                    _pendingToken = null;
                    _mfaController.clear();
                    _errorMessage = null;
                  });
                },
          child: const Text('Back to Sign In'),
        ),
      ],
    );
  }

  Widget _buildDemoCard() {
    return Card(
      key: const Key('demo_account_card'),
      color: AppTheme.primary.withValues(alpha: 0.04),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                  decoration: BoxDecoration(
                    color: AppTheme.accent.withValues(alpha: 0.14),
                    borderRadius: BorderRadius.circular(6),
                  ),
                  child: const Text(
                    'DEMO ACCOUNT (DEV ONLY)',
                    style: TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      color: AppTheme.accent,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            const Text(
              'Staff ID: $_demoStaffId',
              style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
            ),
            const Text(
              'Password: $_demoPassword',
              style: TextStyle(fontSize: 13, color: AppTheme.textSecondary),
            ),
            const Text(
              'School: $_demoSchool',
              style: TextStyle(fontSize: 13, color: AppTheme.textSecondary),
            ),
            const SizedBox(height: 12),
            OutlinedButton.icon(
              key: const Key('use_demo_account_button'),
              onPressed: _loading ? null : _fillDemoCredentials,
              icon: const Icon(Icons.auto_fix_high_outlined, size: 18),
              label: const Text('Use Demo Account'),
            ),
          ],
        ),
      ),
    );
  }
}
