import 'package:flutter/material.dart';
import '../core/theme/app_theme.dart';

/// Clean Metric Card with icon, label, and highlighted value
class StatCardWidget extends StatelessWidget {
  final String label;
  final String value;
  final String subtext;
  final IconData icon;
  final Color iconColor;
  final Color? cardColor;
  final VoidCallback? onTap;

  const StatCardWidget({
    super.key,
    required this.label,
    required this.value,
    required this.subtext,
    required this.icon,
    this.iconColor = AppTheme.primaryOrange,
    this.cardColor,
    this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: cardColor ?? Colors.white,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: AppTheme.borderLight),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  label.toUpperCase(),
                  style: const TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w700,
                    color: AppTheme.inkSecondary,
                    letterSpacing: 0.5,
                  ),
                ),
                Icon(icon, size: 20, color: iconColor),
              ],
            ),
            const SizedBox(height: 10),
            Text(
              value,
              style: const TextStyle(
                fontSize: 22,
                fontWeight: FontWeight.w800,
                color: AppTheme.inkPrimary,
                letterSpacing: -0.5,
              ),
            ),
            const SizedBox(height: 4),
            Text(
              subtext,
              style: const TextStyle(
                fontSize: 12,
                color: AppTheme.inkSecondary,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
