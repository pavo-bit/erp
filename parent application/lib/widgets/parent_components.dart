import 'package:flutter/material.dart';
import '../core/theme/app_theme.dart';

class SectionHeading extends StatelessWidget {
  final String title;
  final String? trailing;
  final VoidCallback? onTrailing;
  const SectionHeading(this.title, {super.key, this.trailing, this.onTrailing});
  @override
  Widget build(BuildContext context) => Row(children: [
    Expanded(child: Text(title, style: const TextStyle(color: AppTheme.ink, fontSize: 16, fontWeight: FontWeight.w800, letterSpacing: -.3))),
    if (trailing != null) TextButton(onPressed: onTrailing, child: Text(trailing!,
      style: const TextStyle(color: AppTheme.forest, fontSize: 11, fontWeight: FontWeight.w800))),
  ]);
}

class ParentCard extends StatelessWidget {
  final Widget child;
  final EdgeInsets padding;
  final Color color;
  final VoidCallback? onTap;
  const ParentCard({super.key, required this.child, this.padding = const EdgeInsets.all(16), this.color = Colors.white, this.onTap});
  @override
  Widget build(BuildContext context) {
    final content = Container(padding: padding, decoration: BoxDecoration(
      color: color, borderRadius: BorderRadius.circular(19), border: Border.all(color: AppTheme.border)), child: child);
    if (onTap == null) return content;
    return Material(color: Colors.transparent, child: InkWell(borderRadius: BorderRadius.circular(19), onTap: onTap, child: content));
  }
}

class StatusPill extends StatelessWidget {
  final String label; final Color color; final Color background;
  const StatusPill(this.label, {super.key, required this.color, required this.background});
  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
    decoration: BoxDecoration(color: background, borderRadius: BorderRadius.circular(30)),
    child: Text(label, style: TextStyle(color: color, fontSize: 10, fontWeight: FontWeight.w800)),
  );
}

class LoadingState extends StatelessWidget {
  const LoadingState({super.key});
  @override
  Widget build(BuildContext context) => const Padding(padding: EdgeInsets.all(30),
    child: Center(child: CircularProgressIndicator(color: AppTheme.forest, strokeWidth: 2.5)));
}

class EmptyState extends StatelessWidget {
  final IconData icon; final String title; final String message;
  const EmptyState({super.key, required this.icon, required this.title, required this.message});
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 34, horizontal: 22),
    child: Column(mainAxisSize: MainAxisSize.min, children: [
      Container(width: 58, height: 58, decoration: const BoxDecoration(color: AppTheme.sage, shape: BoxShape.circle),
        child: Icon(icon, color: AppTheme.forest, size: 26)),
      const SizedBox(height: 14),
      Text(title, textAlign: TextAlign.center, style: const TextStyle(color: AppTheme.ink, fontWeight: FontWeight.w800, fontSize: 15)),
      const SizedBox(height: 6),
      Text(message, textAlign: TextAlign.center, style: const TextStyle(color: AppTheme.secondaryInk, fontSize: 12, height: 1.5)),
    ]),
  );
}

class ErrorState extends StatelessWidget {
  final String message; final VoidCallback onRetry;
  const ErrorState({super.key, required this.message, required this.onRetry});
  @override
  Widget build(BuildContext context) => Padding(padding: const EdgeInsets.all(22), child: Column(mainAxisSize: MainAxisSize.min, children: [
    const Icon(Icons.cloud_off_rounded, color: AppTheme.coral, size: 30),
    const SizedBox(height: 10),
    Text(message, textAlign: TextAlign.center, style: const TextStyle(color: AppTheme.secondaryInk, fontSize: 12, height: 1.5)),
    const SizedBox(height: 12),
    OutlinedButton(onPressed: onRetry, child: const Text('Try again')),
  ]));
}

class ServiceTile extends StatelessWidget {
  final IconData icon; final String title; final String subtitle; final Color color; final Color tint; final VoidCallback onTap;
  const ServiceTile({super.key, required this.icon, required this.title, required this.subtitle, required this.color, required this.tint, required this.onTap});
  @override
  Widget build(BuildContext context) => Material(color: Colors.transparent, child: InkWell(
    borderRadius: BorderRadius.circular(18), onTap: onTap,
    child: Container(constraints: const BoxConstraints(minHeight: 112), padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(color: tint, borderRadius: BorderRadius.circular(18)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
        Container(width: 35, height: 35, decoration: BoxDecoration(color: Colors.white.withValues(alpha: .8), borderRadius: BorderRadius.circular(11)),
          child: Icon(icon, color: color, size: 19)),
        const SizedBox(height: 12),
        Text(title, maxLines: 1, overflow: TextOverflow.ellipsis,
          style: const TextStyle(color: AppTheme.ink, fontSize: 13, fontWeight: FontWeight.w800)),
        const SizedBox(height: 3),
        Text(subtitle, maxLines: 2, overflow: TextOverflow.ellipsis,
          style: const TextStyle(color: AppTheme.secondaryInk, fontSize: 10, height: 1.3)),
      ]),
    ),
  ));
}
