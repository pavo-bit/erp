import 'package:flutter/material.dart';
import 'core/services/api_service.dart';
import 'core/services/storage_service.dart';
import 'core/theme/app_theme.dart';
import 'models/student_model.dart';
import 'models/user_model.dart';
import 'screens/app_shell.dart';
import 'screens/login_screen.dart';
import 'screens/signed_out_screen.dart';
import 'screens/splash_screen.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const SSVMParentApp());
}

class SSVMParentApp extends StatelessWidget {
  const SSVMParentApp({super.key});
  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'SSVM Family',
    debugShowCheckedModeBanner: false,
    theme: AppTheme.lightTheme,
    home: const AppBootstrap(),
  );
}

class AppBootstrap extends StatefulWidget {
  const AppBootstrap({super.key});
  @override
  State<AppBootstrap> createState() => _AppBootstrapState();
}

class _AppBootstrapState extends State<AppBootstrap> {
  bool _loading = true;
  bool _signedOut = false;
  ParentUser? _user;
  StudentModel? _selectedStudent;

  @override
  void initState() {
    super.initState();
    _restoreSession();
  }

  List<StudentModel> _parseChildren(dynamic payload) {
    dynamic items = payload;
    if (items is Map && items['data'] is List) items = items['data'];
    if (items is! List) return [];
    return items.whereType<Map>()
      .map((item) => StudentModel.fromJson(Map<String, dynamic>.from(item)))
      .where((student) => student.id.isNotEmpty)
      .toList();
  }

  Future<void> _restoreSession() async {
    final minimumSplash = Future<void>.delayed(const Duration(milliseconds: 1350));
    ParentUser? restored;
    StudentModel? selected;
    try {
      final profile = await ApiService.restoreParentSession();
      if (profile != null) {
        final children = _parseChildren(await ApiService.get('/guardians/me/students'));
        restored = ParentUser.fromJson(profile, linkedStudents: children);
        await StorageService.saveUser(restored.toJson());
        if (restored.students.isNotEmpty) {
          final savedId = await StorageService.getSelectedStudentId();
          if (savedId != null && savedId != 'ALL') {
            final matching = restored.students.where((child) => child.id == savedId).toList();
            selected = matching.isEmpty ? null : matching.first;
          }
        }
      }
    } catch (_) {
      restored = null;
      selected = null;
    }
    await minimumSplash;
    if (!mounted) return;
    setState(() {
      _user = restored;
      _selectedStudent = selected;
      _loading = false;
    });
  }

  Future<void> _onAuthenticated(Map<String, dynamic> profile) async {
    final children = _parseChildren(await ApiService.get('/guardians/me/students'));
    final user = ParentUser.fromJson(profile, linkedStudents: children);
    await StorageService.saveUser(user.toJson());
    StudentModel? selected;
    if (user.students.isNotEmpty) {
      final savedId = await StorageService.getSelectedStudentId();
      if (savedId != null && savedId != 'ALL') {
        final matching = user.students.where((child) => child.id == savedId).toList();
        selected = matching.isEmpty ? null : matching.first;
      } else {
        selected = null; // Family-wide overview is the default context.
      }
      await StorageService.saveSelectedStudentId(selected?.id ?? 'ALL');
    }
    if (!mounted) return;
    setState(() {
      _user = user;
      _selectedStudent = selected;
      _signedOut = false;
    });
  }

  Future<void> _logout() async {
    await ApiService.logout();
    if (!mounted) return;
    setState(() {
      _user = null;
      _selectedStudent = null;
      _signedOut = true;
    });
  }

  void _selectStudent(StudentModel? student) {
    setState(() => _selectedStudent = student);
    StorageService.saveSelectedStudentId(student?.id ?? 'ALL');
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const SplashScreen();
    if (_signedOut) return SignedOutScreen(onSignIn: () => setState(() => _signedOut = false));
    if (_user == null) return LoginScreen(onAuthenticated: _onAuthenticated);
    return ParentAppShell(
      user: _user!,
      selectedStudent: _selectedStudent,
      onStudentChanged: _selectStudent,
      onLogout: _logout,
    );
  }
}