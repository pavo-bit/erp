import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../core/services/api_service.dart';
import '../core/theme/app_theme.dart';
import '../models/student_model.dart';
import '../widgets/parent_components.dart';

List<Map<String, dynamic>> _asAcademicList(dynamic value) {
  dynamic raw = value;
  if (raw is Map && raw['data'] is List) raw = raw['data'];
  if (raw is! List) return [];
  return raw.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
}
Map<String, dynamic> _academicMap(dynamic value) =>
    value is Map ? Map<String, dynamic>.from(value) : <String, dynamic>{};

class AcademicsScreen extends StatelessWidget {
  final StudentModel student;
  const AcademicsScreen({super.key, required this.student});

  @override
  Widget build(BuildContext context) => DefaultTabController(
    length: 3,
    child: Scaffold(
      appBar: AppBar(
        title: Text(student.fullName, maxLines: 1, overflow: TextOverflow.ellipsis),
        bottom: const TabBar(
          isScrollable: true, labelColor: AppTheme.forest,
          unselectedLabelColor: AppTheme.secondaryInk, indicatorColor: AppTheme.forest,
          tabs: [Tab(text: 'Homework'), Tab(text: 'Results'), Tab(text: 'Timetable')],
        ),
      ),
      body: TabBarView(children: [
        _HomeworkTab(student: student),
        _ResultsTab(student: student),
        _TimetableTab(student: student),
      ]),
    ),
  );
}

class _HomeworkTab extends StatefulWidget {
  final StudentModel student;
  const _HomeworkTab({required this.student});
  @override
  State<_HomeworkTab> createState() => _HomeworkTabState();
}
class _HomeworkTabState extends State<_HomeworkTab> {
  late Future<List<Map<String, dynamic>>> _future;
  @override
  void initState() { super.initState(); _load(); }
  @override
  void didUpdateWidget(covariant _HomeworkTab oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.student.id != widget.student.id) _load();
  }
  void _load() => _future = ApiService.get('/assignments', queryParameters: {
    'studentId': widget.student.id, 'limit': 50,
  }).then(_asAcademicList);

  @override
  Widget build(BuildContext context) => FutureBuilder<List<Map<String, dynamic>>>(
    future: _future,
    builder: (context, snapshot) {
      if (snapshot.connectionState == ConnectionState.waiting) return const LoadingState();
      if (snapshot.hasError) return ErrorState(
        message: snapshot.error is ApiException ? (snapshot.error as ApiException).message : 'Homework could not be loaded.',
        onRetry: () => setState(_load));
      final items = snapshot.data ?? [];
      if (items.isEmpty) return const EmptyState(icon: Icons.menu_book_outlined, title: 'No homework published',
        message: 'New assignments published by your child’s teachers will appear here.');
      return ListView(padding: const EdgeInsets.all(16), children: items.map((item) {
        final subject = _academicMap(item['subjectRef']);
        final due = DateTime.tryParse((item['dueDate'] ?? '').toString());
        final submissions = item['submissions'] is List ? item['submissions'] as List : const [];
        final submission = submissions.whereType<Map>().map(_academicMap).firstWhere(
          (s) => s['studentId'] == widget.student.id, orElse: () => <String, dynamic>{});
        final status = (submission['status'] ?? 'NOT SUBMITTED').toString().toUpperCase();
        return Padding(padding: const EdgeInsets.only(bottom: 10), child: ParentCard(child: Column(
          crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Expanded(child: Text((item['title'] ?? 'Assignment').toString(),
                style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w800, color: AppTheme.ink))),
              StatusPill(status, color: status == 'SUBMITTED' ? AppTheme.green : AppTheme.amber,
                background: status == 'SUBMITTED' ? AppTheme.greenSoft : AppTheme.amberSoft),
            ]),
            const SizedBox(height: 6),
            Text((subject['name'] ?? 'Subject').toString(), style: const TextStyle(color: AppTheme.secondaryInk, fontSize: 11)),
            if ((item['description'] ?? '').toString().isNotEmpty) ...[
              const SizedBox(height: 7),
              Text(item['description'].toString(), maxLines: 3, overflow: TextOverflow.ellipsis,
                style: const TextStyle(color: AppTheme.secondaryInk, fontSize: 11, height: 1.4)),
            ],
            const SizedBox(height: 9),
            Row(children: [
              const Icon(Icons.event_outlined, size: 14, color: AppTheme.mutedInk),
              const SizedBox(width: 5),
              Text(due == null ? 'Due date not provided' : 'Due ${DateFormat('d MMM yyyy').format(due)}',
                style: const TextStyle(color: AppTheme.secondaryInk, fontSize: 10)),
            ]),
          ],
        )));
      }).toList());
    },
  );
}

class _ResultsTab extends StatefulWidget {
  final StudentModel student;
  const _ResultsTab({required this.student});
  @override
  State<_ResultsTab> createState() => _ResultsTabState();
}
class _ResultsTabState extends State<_ResultsTab> {
  late Future<List<Map<String, dynamic>>> _future;
  @override
  void initState() { super.initState(); _load(); }
  @override
  void didUpdateWidget(covariant _ResultsTab oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.student.id != widget.student.id) _load();
  }
  void _load() => _future = ApiService.get('/parent/children/${widget.student.id}/results').then(_asAcademicList);

  @override
  Widget build(BuildContext context) => FutureBuilder<List<Map<String, dynamic>>>(
    future: _future,
    builder: (context, snapshot) {
      if (snapshot.connectionState == ConnectionState.waiting) return const LoadingState();
      if (snapshot.hasError) return ErrorState(
        message: snapshot.error is ApiException ? (snapshot.error as ApiException).message : 'Published results could not be loaded.',
        onRetry: () => setState(_load));
      final marks = snapshot.data ?? [];
      if (marks.isEmpty) return const EmptyState(icon: Icons.school_outlined, title: 'No published results yet',
        message: 'Your school’s published exam results will appear here.');
      final grouped = <String, List<Map<String, dynamic>>>{};
      for (final mark in marks) {
        final examSubject = _academicMap(mark['examSubject']);
        final exam = _academicMap(examSubject['exam']);
        final name = (exam['name'] ?? 'Exam').toString();
        grouped.putIfAbsent(name, () => []).add(mark);
      }
      return ListView(padding: const EdgeInsets.all(16), children: grouped.entries.map((entry) {
        return Padding(padding: const EdgeInsets.only(bottom: 13), child: ParentCard(child: Column(
          crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(entry.key, style: const TextStyle(color: AppTheme.forest, fontWeight: FontWeight.w900, fontSize: 14)),
            const Divider(height: 20),
            ...entry.value.map((mark) {
              final examSubject = _academicMap(mark['examSubject']);
              final subject = _academicMap(examSubject['subject']);
              final total = double.tryParse((examSubject['maxMarks'] ?? '100').toString()) ?? 100;
              final score = double.tryParse((mark['marksObtained'] ?? '0').toString()) ?? 0;
              final fraction = total <= 0 ? 0.0 : (score / total).clamp(0.0, 1.0);
              return Padding(padding: const EdgeInsets.only(bottom: 12), child: Column(
                crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    Expanded(child: Text((subject['name'] ?? 'Subject').toString(),
                      style: const TextStyle(color: AppTheme.ink, fontWeight: FontWeight.w700, fontSize: 12))),
                    Text('${score.toStringAsFixed(0)} / ${total.toStringAsFixed(0)}',
                      style: const TextStyle(color: AppTheme.forest, fontWeight: FontWeight.w900, fontSize: 12)),
                    if ((mark['grade'] ?? '').toString().isNotEmpty) ...[
                      const SizedBox(width: 7),
                      StatusPill(mark['grade'].toString(), color: AppTheme.blue, background: AppTheme.blueSoft),
                    ],
                  ]),
                  const SizedBox(height: 6),
                  ClipRRect(borderRadius: BorderRadius.circular(10), child: LinearProgressIndicator(
                    value: fraction, minHeight: 6, backgroundColor: AppTheme.ivory,
                    valueColor: const AlwaysStoppedAnimation<Color>(AppTheme.green))),
                ],
              ));
            }),
          ],
        )));
      }).toList());
    },
  );
}

class _TimetableTab extends StatefulWidget {
  final StudentModel student;
  const _TimetableTab({required this.student});
  @override
  State<_TimetableTab> createState() => _TimetableTabState();
}
class _TimetableTabState extends State<_TimetableTab> {
  late Future<List<Map<String, dynamic>>> _future;
  @override
  void initState() { super.initState(); _load(); }
  @override
  void didUpdateWidget(covariant _TimetableTab oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.student.id != widget.student.id) _load();
  }
  void _load() => _future = ApiService.get('/parent/children/${widget.student.id}/timetable').then(_asAcademicList);

  @override
  Widget build(BuildContext context) => FutureBuilder<List<Map<String, dynamic>>>(
    future: _future,
    builder: (context, snapshot) {
      if (snapshot.connectionState == ConnectionState.waiting) return const LoadingState();
      if (snapshot.hasError) return ErrorState(
        message: snapshot.error is ApiException ? (snapshot.error as ApiException).message : 'Timetable could not be loaded.',
        onRetry: () => setState(_load));
      final days = snapshot.data ?? [];
      if (days.isEmpty) return const EmptyState(icon: Icons.calendar_view_week_outlined,
        title: 'Timetable not published', message: 'Your child’s latest class timetable will appear here when available.');
      return ListView(padding: const EdgeInsets.all(16), children: days.map((day) {
        final slots = day['slots'] is List ? (day['slots'] as List).whereType<Map>().map(_academicMap).toList() : <Map<String, dynamic>>[];
        return Padding(padding: const EdgeInsets.only(bottom: 12), child: ParentCard(child: Column(
          crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text((day['day'] ?? 'School day').toString(),
              style: const TextStyle(color: AppTheme.forest, fontWeight: FontWeight.w900, fontSize: 14)),
            const SizedBox(height: 10),
            if (slots.isEmpty) const Text('No periods published for this day.', style: TextStyle(color: AppTheme.secondaryInk, fontSize: 11)),
            ...slots.map((slot) {
              final assignment = _academicMap(slot['teacherSubjectAssignment']);
              final subject = _academicMap(assignment['subject']);
              final teacher = _academicMap(assignment['teacher']);
              final teacherUser = _academicMap(teacher['user']);
              return Padding(padding: const EdgeInsets.only(bottom: 9), child: Row(children: [
                Container(width: 35, height: 35, decoration: BoxDecoration(color: AppTheme.blueSoft, borderRadius: BorderRadius.circular(10)),
                  child: Center(child: Text((slot['period'] ?? '').toString(),
                    style: const TextStyle(color: AppTheme.blue, fontSize: 11, fontWeight: FontWeight.w900)))),
                const SizedBox(width: 10),
                Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text((subject['name'] ?? 'Period').toString(),
                    style: const TextStyle(color: AppTheme.ink, fontSize: 12, fontWeight: FontWeight.w800)),
                  Text((teacherUser['name'] ?? 'Teacher not assigned').toString(),
                    style: const TextStyle(color: AppTheme.secondaryInk, fontSize: 10)),
                ])),
                Text((slot['startTime'] ?? '').toString(), style: const TextStyle(color: AppTheme.secondaryInk, fontSize: 10)),
              ]));
            }),
          ],
        )));
      }).toList());
    },
  );
}
