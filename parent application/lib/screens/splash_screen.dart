import 'package:flutter/material.dart';
import '../core/theme/app_theme.dart';

class SplashScreen extends StatefulWidget {
  const SplashScreen({super.key});
  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen> with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(
    vsync: this, duration: const Duration(milliseconds: 1300),
  )..forward();

  @override
  void dispose() { _controller.dispose(); super.dispose(); }

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: AppTheme.forestDeep,
    body: Stack(children: [
      Positioned(top: -90, right: -70, child: _orb(250, AppTheme.green.withValues(alpha: .18))),
      Positioned(bottom: -120, left: -85, child: _orb(280, AppTheme.gold.withValues(alpha: .10))),
      Center(child: FadeTransition(
        opacity: CurvedAnimation(parent: _controller, curve: Curves.easeOut),
        child: ScaleTransition(
          scale: Tween<double>(begin: .88, end: 1).animate(
            CurvedAnimation(parent: _controller, curve: Curves.easeOutBack)),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Container(
              width: 82, height: 82,
              decoration: BoxDecoration(color: Colors.white.withValues(alpha: .10),
                borderRadius: BorderRadius.circular(27), border: Border.all(color: Colors.white.withValues(alpha: .18))),
              child: const Center(child: Text('SS', style: TextStyle(
                color: Colors.white, fontWeight: FontWeight.w900, fontSize: 27, letterSpacing: -2))),
            ),
            const SizedBox(height: 25),
            const Text('SSVM FAMILY', style: TextStyle(
              color: Color(0xFFB9D8C8), letterSpacing: 4, fontSize: 11, fontWeight: FontWeight.w800)),
            const SizedBox(height: 9),
            const Text('Growing together.', style: TextStyle(
              color: Colors.white, fontSize: 28, fontWeight: FontWeight.w700, letterSpacing: -1)),
          ]),
        ),
      )),
      Positioned(bottom: 42, left: 0, right: 0, child: Column(children: [
        SizedBox(width: 24, height: 24, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white.withValues(alpha: .65))),
        const SizedBox(height: 14),
        Text('YOUR FAMILY. ONE SCHOOL SPACE.',
          style: TextStyle(color: Colors.white.withValues(alpha: .48), fontSize: 9, letterSpacing: 2, fontWeight: FontWeight.w700)),
      ])),
    ]),
  );

  Widget _orb(double size, Color color) => Container(
    width: size, height: size,
    decoration: BoxDecoration(shape: BoxShape.circle, color: color),
  );
}
