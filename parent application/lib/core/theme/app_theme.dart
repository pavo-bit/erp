import 'package:flutter/material.dart';

/// Locked SSVM Parent palette: forest green, warm ivory, soft sage and gold.
class AppTheme {
  static const Color forest = Color(0xFF154C3A);
  static const Color forestDeep = Color(0xFF10382B);
  static const Color ivory = Color(0xFFF7F8F4);
  static const Color sage = Color(0xFFE8F1EB);
  static const Color gold = Color(0xFFE4B85A);
  static const Color ink = Color(0xFF26352E);
  static const Color secondaryInk = Color(0xFF718078);
  static const Color mutedInk = Color(0xFF9BA69F);
  static const Color border = Color(0xFFE5EAE4);
  static const Color blueSoft = Color(0xFFEAF3F9);
  static const Color blue = Color(0xFF3E6F98);
  static const Color greenSoft = Color(0xFFEAF5EE);
  static const Color green = Color(0xFF2E6E4F);
  static const Color amberSoft = Color(0xFFFFF4D8);
  static const Color amber = Color(0xFF825C1A);
  static const Color coralSoft = Color(0xFFFCEDEA);
  static const Color coral = Color(0xFFB84E42);
  static const Color lavenderSoft = Color(0xFFF1EDFA);
  static const Color lavender = Color(0xFF765B98);

  static ThemeData get lightTheme {
    final scheme = ColorScheme.fromSeed(seedColor: forest, brightness: Brightness.light)
        .copyWith(primary: forest, secondary: green, surface: Colors.white, error: coral);
    return ThemeData(
      useMaterial3: true,
      colorScheme: scheme,
      scaffoldBackgroundColor: ivory,
      fontFamily: 'sans-serif',
      appBarTheme: const AppBarTheme(
        backgroundColor: ivory,
        foregroundColor: ink,
        elevation: 0,
        titleTextStyle: TextStyle(color: ink, fontSize: 19, fontWeight: FontWeight.w800, letterSpacing: -0.4),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: const Color(0xFFFBFCF9),
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 17),
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(15), borderSide: const BorderSide(color: border)),
        enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(15), borderSide: const BorderSide(color: border)),
        focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(15), borderSide: const BorderSide(color: forest, width: 1.5)),
        hintStyle: const TextStyle(color: mutedInk, fontSize: 14),
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: forest, foregroundColor: Colors.white,
          minimumSize: const Size.fromHeight(52), elevation: 0,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(15)),
          textStyle: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
        ),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: Colors.white, indicatorColor: sage, height: 72,
        labelTextStyle: MaterialStateProperty.resolveWith((states) => TextStyle(
          fontSize: 11,
          fontWeight: states.contains(MaterialState.selected) ? FontWeight.w800 : FontWeight.w600,
          color: states.contains(MaterialState.selected) ? forest : secondaryInk,
        )),
      ),
      dividerColor: border,
    );
  }
}
