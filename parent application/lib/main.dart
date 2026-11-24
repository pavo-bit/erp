import 'package:flutter/material.dart';
import 'core/services/storage_service.dart';
import 'core/theme/app_theme.dart';
import 'models/user_model.dart';
import 'screens/login_screen.dart';
import 'screens/dashboard_screen.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();

  // Check existing session
  final token = await StorageService.getToken();
  final userJson = await StorageService.getUser();

  ParentUser? initialUser;
  if (token != null && token.isNotEmpty && userJson != null) {
    try {
      initialUser = ParentUser.fromJson(userJson);
    } catch (_) {
      initialUser = null;
    }
  }

  runApp(SSVMParentApp(initialUser: initialUser));
}

class SSVMParentApp extends StatelessWidget {
  final ParentUser? initialUser;

  const SSVMParentApp({super.key, this.initialUser});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'SSVM Parent',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.lightTheme,
      home: initialUser != null
          ? DashboardScreen(user: initialUser!)
          : const LoginScreen(),
    );
  }
}
