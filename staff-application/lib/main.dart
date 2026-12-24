import 'package:flutter/material.dart';
import 'authentication/auth_models.dart';
import 'authentication/auth_service.dart';
import 'config/api_config.dart';
import 'core/storage/secure_storage_service.dart';
import 'core/theme/app_theme.dart';
import 'features/login/login_screen.dart';
import 'navigation/staff_shell.dart';
import 'network/api_client.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  ApiConfig.validateConfig();
  runApp(const SsvmStaffApp());
}

class SsvmStaffApp extends StatefulWidget {
  const SsvmStaffApp({super.key});

  @override
  State<SsvmStaffApp> createState() => _SsvmStaffAppState();
}

class _SsvmStaffAppState extends State<SsvmStaffApp> {
  bool _initializing = true;
  StaffUser? _user;
  List<SchoolModuleEntitlement> _entitlements = const [];

  @override
  void initState() {
    super.initState();
    ApiClient.onSessionExpired = _handleSessionExpired;
    _restoreSession();
  }

  void _handleSessionExpired() {
    if (!mounted) return;
    setState(() {
      _user = null;
      _entitlements = const [];
    });
  }

  Future<void> _restoreSession() async {
    try {
      final token = await SecureStorageService.getAccessToken();
      if (token == null || token.isEmpty) {
        if (mounted) setState(() => _initializing = false);
        return;
      }
      final user = await AuthService.fetchCurrentUser();
      final entitlements = await _safeFetchEntitlements();
      if (!mounted) return;
      setState(() {
        _user = user;
        _entitlements = entitlements;
        _initializing = false;
      });
    } catch (_) {
      await SecureStorageService.clearSession();
      if (mounted) {
        setState(() {
          _user = null;
          _entitlements = const [];
          _initializing = false;
        });
      }
    }
  }

  Future<List<SchoolModuleEntitlement>> _safeFetchEntitlements() async {
    try {
      return await AuthService.fetchModuleEntitlements();
    } catch (_) {
      return const [];
    }
  }

  Future<void> _refreshContext() async {
    try {
      final user = await AuthService.fetchCurrentUser();
      final entitlements = await _safeFetchEntitlements();
      if (!mounted) return;
      setState(() {
        _user = user;
        _entitlements = entitlements;
      });
    } catch (_) {}
  }

  Future<void> _logout() async {
    await AuthService.logout();
    if (!mounted) return;
    setState(() {
      _user = null;
      _entitlements = const [];
    });
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'SSVM Staff Portal',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light(),
      home: _buildHome(),
    );
  }

  Widget _buildHome() {
    if (_initializing) {
      return const Scaffold(
        body: Center(child: CircularProgressIndicator()),
      );
    }

    final user = _user;
    if (user == null) {
      return LoginScreen(
        onLoginSuccess: (loggedInUser, entitlements) {
          setState(() {
            _user = loggedInUser;
            _entitlements = entitlements;
          });
        },
      );
    }

    return StaffShell(
      user: user,
      entitlements: _entitlements,
      onRefreshContext: _refreshContext,
      onLogout: _logout,
    );
  }
}
