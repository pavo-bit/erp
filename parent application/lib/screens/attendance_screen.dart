import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../core/services/api_service.dart';
import '../core/theme/app_theme.dart';
import '../models/student_model.dart';
import '../widgets/parent_components.dart';

class AttendanceScreen extends StatefulWidget {
  final StudentModel student;
  const AttendanceScreen({super.key, required this.student});
  @override
  State<AttendanceScreen> createState() => _AttendanceScreenState();
}

class _AttendanceScreenState extends State<AttendanceScreen> {
  DateTime _month = DateTime(DateTime.now().year, DateTime.now().month);
  Future<List<Map<String, dynamic>>>? _future;

  @override
  void initState() { super.initState(); _load(); }
  @override
  void didUpdateWidget(covariant AttendanceScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.student.id != widget.student.id) _load();
  }

  void _load() {
    final month = DateFormat('yyyy-MM').format(_month);
    _future = ApiService.get('/attendance', queryParameters: {
      'studentId': widget.student.id, 'month': month, 'limit': 100,
    }).then(_items);
  }

  List<Map<String, dynamic>> _items(dynamic value) {
    dynamic raw = value;
    if (raw is Map && raw['data'] is List) raw = raw['data'];
    if (raw is! List) return [];
    return raw.whereType<Map>().map((entry) => Map<String, dynamic>.from(entry)).toList();
  }

  void _changeMonth(int delta) {
    setState(() { _month = DateTime(_month.year, _month.month + delta); _load(); });
  }
  String _key(DateTime date) => DateFormat('yyyy-MM-dd').format(date);

  @override
  Widget build(BuildContext context) => RefreshIndicator(
    color: AppTheme.forest,
    onRefresh: () async { setState(_load); await _future; },
    child: ListView(padding: const EdgeInsets.all(18), children: [
      Text('${widget.student.fullName}’s attendance',
        style: const TextStyle(fontSize: 22, color: AppTheme.forestDeep, fontWeight: FontWeight.w900)),
      const SizedBox(height: 5),
      Text('${widget.student.classLabel} · Attendance record',
        style: const TextStyle(fontSize: 11, color: AppTheme.secondaryInk)),
      const SizedBox(height: 18),
      FutureBuilder<List<Map<String, dynamic>>>(
        future: _future,
        builder: (context, snapshot) {
          if (snapshot.connectionState == ConnectionState.waiting) return const LoadingState();
          if (snapshot.hasError) return ErrorState(
            message: snapshot.error is ApiException ? (snapshot.error as ApiException).message : 'Attendance records could not be loaded.',
            onRetry: () => setState(_load));
          final records = snapshot.data ?? [];
          final statuses = <String, String>{};
          for (final item in records) {
            final parsed = DateTime.tryParse((item['date'] ?? '').toString());
            if (parsed != null) statuses[_key(parsed)] = (item['status'] ?? 'UNKNOWN').toString().toUpperCase();
          }
          final present = statuses.values.where((s) => s == 'PRESENT' || s == 'LATE').length;
          final absent = statuses.values.where((s) => s == 'ABSENT').length;
          final onLeave = statuses.values.where((s) => s == 'EXCUSED' || s == 'LEAVE').length;
          final percentage = statuses.isEmpty ? null : (present / statuses.length) * 100;
          return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            ParentCard(child: Row(children: [
              SizedBox(width: 82, height: 82, child: Stack(alignment: Alignment.center, children: [
                SizedBox.expand(child: CircularProgressIndicator(
                  value: percentage == null ? 0 : percentage / 100,
                  strokeWidth: 8, backgroundColor: AppTheme.border,
                  valueColor: const AlwaysStoppedAnimation(AppTheme.green))),
                Text(percentage == null ? '—' : '${percentage.toStringAsFixed(0)}%',
                  style: const TextStyle(color: AppTheme.forest, fontWeight: FontWeight.w900, fontSize: 17)),
              ])),
              const SizedBox(width: 18),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                const Text('Monthly presence', style: TextStyle(color: AppTheme.ink, fontWeight: FontWeight.w800, fontSize: 15)),
                const SizedBox(height: 5),
                Text(percentage == null ? 'No attendance has been published for this month.' : 'Based on $present present/late days out of ${statuses.length} published records.',
                  style: const TextStyle(color: AppTheme.secondaryInk, fontSize: 11, height: 1.4)),
              ])),
            ])),
            const SizedBox(height: 12),
            Row(children: [
              Expanded(child: _CountCard(label: 'Present', value: '$present', color: AppTheme.green, tint: AppTheme.greenSoft)),
              const SizedBox(width: 9),
              Expanded(child: _CountCard(label: 'Absent', value: '$absent', color: AppTheme.coral, tint: AppTheme.coralSoft)),
              const SizedBox(width: 9),
              Expanded(child: _CountCard(label: 'Leave', value: '$onLeave', color: AppTheme.amber, tint: AppTheme.amberSoft)),
            ]),
            const SizedBox(height: 20),
            ParentCard(child: Column(children: [
              Row(children: [
                IconButton(onPressed: () => _changeMonth(-1), icon: const Icon(Icons.chevron_left_rounded)),
                Expanded(child: Text(DateFormat('MMMM yyyy').format(_month), textAlign: TextAlign.center,
                  style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15, color: AppTheme.ink))),
                IconButton(onPressed: () => _changeMonth(1), icon: const Icon(Icons.chevron_right_rounded)),
              ]),
              const SizedBox(height: 8),
              Row(children: const ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((day) =>
                Expanded(child: Center(child: Text(day, style: TextStyle(fontSize: 10,
                  color: AppTheme.secondaryInk, fontWeight: FontWeight.w800))))).toList()),
              const SizedBox(height: 8),
              _AttendanceCalendar(month: _month, statuses: statuses, keyFor: _key),
              const SizedBox(height: 14),
              Wrap(spacing: 13, runSpacing: 8, children: const [
                _Legend(color: AppTheme.green, label: 'Present'),
                _Legend(color: AppTheme.coral, label: 'Absent'),
                _Legend(color: AppTheme.amber, label: 'Leave'),
                _Legend(color: AppTheme.blue, label: 'Late'),
              ]),
            ])),
            const SizedBox(height: 18),
            const SectionHeading('Recent attendance records'),
            if (records.isEmpty)
              const EmptyState(icon: Icons.event_available_outlined, title: 'No records published',
                message: 'The school has not published attendance records for this month yet.')
            else
              ...records.take(20).map((record) {
                final date = DateTime.tryParse((record['date'] ?? '').toString());
                final status = (record['status'] ?? 'UNKNOWN').toString().toUpperCase();
                final style = _statusStyle(status);
                return Padding(padding: const EdgeInsets.only(bottom: 8), child: ParentCard(child: Row(children: [
                  Container(width: 40, height: 40, decoration: BoxDecoration(color: style.$2, borderRadius: BorderRadius.circular(12)),
                    child: Icon(Icons.calendar_today_outlined, color: style.$1, size: 18)),
                  const SizedBox(width: 12),
                  Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(date == null ? 'Attendance date' : DateFormat('EEE, d MMM yyyy').format(date),
                      style: const TextStyle(color: AppTheme.ink, fontSize: 12, fontWeight: FontWeight.w800)),
                    if ((record['remarks'] ?? '').toString().isNotEmpty)
                      Text(record['remarks'].toString(), style: const TextStyle(color: AppTheme.secondaryInk, fontSize: 10)),
                  ])),
                  StatusPill(status, color: style.$1, background: style.$2),
                ])));
              }),
            const SizedBox(height: 12),
            ParentCard(color: AppTheme.blueSoft, child: const Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Icon(Icons.info_outline_rounded, color: AppTheme.blue, size: 19), SizedBox(width: 10),
              Expanded(child: Text('Parent leave application is not enabled in the current ERP API workflow. Please contact the school office to submit or correct a leave request.',
                style: TextStyle(color: AppTheme.secondaryInk, fontSize: 11, height: 1.45))),
            ])),
          ]);
        },
      ),
    ]),
  );

  (Color, Color) _statusStyle(String status) {
    switch (status) {
      case 'PRESENT': return (AppTheme.green, AppTheme.greenSoft);
      case 'ABSENT': return (AppTheme.coral, AppTheme.coralSoft);
      case 'LATE': return (AppTheme.blue, AppTheme.blueSoft);
      case 'LEAVE':
      case 'EXCUSED': return (AppTheme.amber, AppTheme.amberSoft);
      default: return (AppTheme.secondaryInk, AppTheme.ivory);
    }
  }
}

class _AttendanceCalendar extends StatelessWidget {
  final DateTime month; final Map<String, String> statuses; final String Function(DateTime) keyFor;
  const _AttendanceCalendar({super.key, required this.month, required this.statuses, required this.keyFor});
  @override
  Widget build(BuildContext context) {
    final first = DateTime(month.year, month.month, 1);
    final startOffset = first.weekday % 7;
    final daysInMonth = DateUtils.getDaysInMonth(month.year, month.month);
    final cellCount = ((startOffset + daysInMonth + 6) ~/ 7) * 7;
    return GridView.builder(
      shrinkWrap: true, physics: const NeverScrollableScrollPhysics(), itemCount: cellCount,
      gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(crossAxisCount: 7, mainAxisSpacing: 4, crossAxisSpacing: 2),
      itemBuilder: (context, index) {
        final day = index - startOffset + 1;
        if (day < 1 || day > daysInMonth) return const SizedBox.shrink();
        final date = DateTime(month.year, month.month, day);
        final status = statuses[keyFor(date)];
        final color = _calendarStatus(status);
        final today = DateUtils.isSameDay(date, DateTime.now());
        return Container(
          margin: const EdgeInsets.all(1),
          decoration: BoxDecoration(color: today ? AppTheme.sage : Colors.transparent,
            borderRadius: BorderRadius.circular(10), border: today ? Border.all(color: AppTheme.forest, width: 1) : null),
          child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
            Text('$day', style: TextStyle(fontSize: 11, color: status == null ? AppTheme.secondaryInk : AppTheme.ink,
              fontWeight: today ? FontWeight.w900 : FontWeight.w600)),
            const SizedBox(height: 3),
            if (color != null) Container(width: 5, height: 5, decoration: BoxDecoration(color: color, shape: BoxShape.circle)),
          ]),
        );
      },
    );
  }
  Color? _calendarStatus(String? status) {
    switch (status) {
      case 'PRESENT': return AppTheme.green;
      case 'ABSENT': return AppTheme.coral;
      case 'LATE': return AppTheme.blue;
      case 'LEAVE':
      case 'EXCUSED': return AppTheme.amber;
      default: return null;
    }
  }
}

class _CountCard extends StatelessWidget {
  final String label; final String value; final Color color; final Color tint;
  const _CountCard({required this.label, required this.value, required this.color, required this.tint});
  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(vertical: 13, horizontal: 8),
    decoration: BoxDecoration(color: tint, borderRadius: BorderRadius.circular(15)),
    child: Column(children: [
      Text(value, style: TextStyle(color: color, fontSize: 20, fontWeight: FontWeight.w900)),
      const SizedBox(height: 3),
      Text(label, style: const TextStyle(color: AppTheme.secondaryInk, fontSize: 10, fontWeight: FontWeight.w700)),
    ]),
  );
}

class _Legend extends StatelessWidget {
  final Color color; final String label;
  const _Legend({required this.color, required this.label});
  @override
  Widget build(BuildContext context) => Row(mainAxisSize: MainAxisSize.min, children: [
    Container(width: 7, height: 7, decoration: BoxDecoration(color: color, shape: BoxShape.circle)),
    const SizedBox(width: 5),
    Text(label, style: const TextStyle(color: AppTheme.secondaryInk, fontSize: 9)),
  ]);
}
