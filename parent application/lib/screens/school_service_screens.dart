import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../core/services/api_service.dart';
import '../core/theme/app_theme.dart';
import '../models/student_model.dart';
import '../widgets/parent_components.dart';

List<Map<String, dynamic>> _serviceList(dynamic value) {
  dynamic raw = value;
  if (raw is Map && raw['data'] is List) raw = raw['data'];
  if (raw is! List) return [];
  return raw.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
}
Map<String, dynamic> _serviceMap(dynamic value) =>
    value is Map ? Map<String, dynamic>.from(value) : <String, dynamic>{};

class NoticesScreen extends StatefulWidget {
  const NoticesScreen({super.key});
  @override
  State<NoticesScreen> createState() => _NoticesScreenState();
}
class _NoticesScreenState extends State<NoticesScreen> {
  late Future<List<Map<String, dynamic>>> _future;
  @override
  void initState() { super.initState(); _load(); }
  void _load() => _future = ApiService.get('/notices', queryParameters: {'limit': 50}).then(_serviceList);

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('News & Notices')),
    body: RefreshIndicator(color: AppTheme.forest,
      onRefresh: () async { setState(_load); await _future; },
      child: FutureBuilder<List<Map<String, dynamic>>>(
        future: _future,
        builder: (context, snapshot) {
          if (snapshot.connectionState == ConnectionState.waiting) return const LoadingState();
          if (snapshot.hasError) return ListView(children: [ErrorState(
            message: snapshot.error is ApiException ? (snapshot.error as ApiException).message : 'School notices are unavailable.',
            onRetry: () => setState(_load))]);
          final notices = snapshot.data ?? [];
          if (notices.isEmpty) return const EmptyState(icon: Icons.notifications_none_rounded,
            title: 'No notices available', message: 'Published school notices and circulars will appear here.');
          return ListView(padding: const EdgeInsets.all(16), children: notices.map((notice) {
            final date = DateTime.tryParse((notice['createdAt'] ?? '').toString());
            return Padding(padding: const EdgeInsets.only(bottom: 11), child: ParentCard(child: Column(
              crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  StatusPill((notice['category'] ?? 'GENERAL').toString().toUpperCase(), color: AppTheme.green, background: AppTheme.greenSoft),
                  const Spacer(),
                  Text(date == null ? '' : DateFormat('d MMM yyyy').format(date),
                    style: const TextStyle(color: AppTheme.mutedInk, fontSize: 10)),
                ]),
                const SizedBox(height: 10),
                Text((notice['title'] ?? 'School notice').toString(),
                  style: const TextStyle(color: AppTheme.ink, fontSize: 14, fontWeight: FontWeight.w900)),
                const SizedBox(height: 7),
                Text((notice['content'] ?? '').toString(),
                  style: const TextStyle(color: AppTheme.secondaryInk, fontSize: 12, height: 1.5)),
                if ((notice['attachment'] ?? '').toString().isNotEmpty) ...[
                  const SizedBox(height: 10),
                  const Row(children: [
                    Icon(Icons.attach_file, size: 15, color: AppTheme.blue), SizedBox(width: 5),
                    Text('Attachment available in school notice', style: TextStyle(color: AppTheme.blue, fontSize: 10)),
                  ]),
                ],
              ],
            )));
          }).toList());
        },
      ),
    ),
  );
}

class TransportScreen extends StatefulWidget {
  final StudentModel student;
  const TransportScreen({super.key, required this.student});
  @override
  State<TransportScreen> createState() => _TransportScreenState();
}
class _TransportScreenState extends State<TransportScreen> {
  late Future<List<Map<String, dynamic>>> _future;
  @override
  void initState() { super.initState(); _load(); }
  void _load() => _future = ApiService.get('/transport/allocations',
    queryParameters: {'studentId': widget.student.id}).then(_serviceList);

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Transport')),
    body: FutureBuilder<List<Map<String, dynamic>>>(
      future: _future,
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) return const LoadingState();
        if (snapshot.hasError) return ErrorState(
          message: snapshot.error is ApiException ? (snapshot.error as ApiException).message : 'Transport allocation could not be loaded.',
          onRetry: () => setState(_load));
        final allocations = snapshot.data ?? [];
        if (allocations.isEmpty) return const EmptyState(icon: Icons.directions_bus_outlined,
          title: 'No transport allocation', message: 'No active bus or route allocation was returned for this child.');
        return ListView(padding: const EdgeInsets.all(18), children: allocations.map((allocation) {
          final stop = _serviceMap(allocation['stop']);
          final route = _serviceMap(stop['route']);
          final vehicle = _serviceMap(route['vehicle']);
          final driver = _serviceMap(vehicle['driver']);
          return Padding(padding: const EdgeInsets.only(bottom: 12), child: ParentCard(child: Column(
            crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Container(width: 43, height: 43, decoration: BoxDecoration(color: AppTheme.blueSoft, borderRadius: BorderRadius.circular(13)),
                  child: const Icon(Icons.directions_bus_rounded, color: AppTheme.blue)),
                const SizedBox(width: 11),
                Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text((route['name'] ?? 'Assigned route').toString(),
                    style: const TextStyle(color: AppTheme.ink, fontSize: 14, fontWeight: FontWeight.w900)),
                  Text((vehicle['registrationNumber'] ?? 'Vehicle details unavailable').toString(),
                    style: const TextStyle(color: AppTheme.secondaryInk, fontSize: 10)),
                ])),
              ]),
              const Divider(height: 23),
              _InfoLine(label: 'Pickup / drop stop', value: (stop['name'] ?? 'Not provided').toString()),
              _InfoLine(label: 'Pickup time', value: (stop['pickupTime'] ?? 'Not provided').toString()),
              _InfoLine(label: 'Drop time', value: (stop['dropoffTime'] ?? 'Not provided').toString()),
              _InfoLine(label: 'Driver', value: (driver['name'] ?? 'Not assigned').toString()),
              if ((driver['phone'] ?? '').toString().isNotEmpty)
                _InfoLine(label: 'Driver contact', value: driver['phone'].toString()),
              const SizedBox(height: 10),
              const Text('Live vehicle tracking is shown only when live GPS telemetry is enabled and reporting for this vehicle.',
                style: TextStyle(color: AppTheme.secondaryInk, fontSize: 10, height: 1.45)),
            ],
          )));
        }).toList());
      },
    ),
  );
}

class BehaviourScreen extends StatefulWidget {
  final StudentModel student;
  const BehaviourScreen({super.key, required this.student});
  @override
  State<BehaviourScreen> createState() => _BehaviourScreenState();
}
class _BehaviourScreenState extends State<BehaviourScreen> {
  late Future<List<Map<String, dynamic>>> _future;
  @override
  void initState() { super.initState(); _load(); }
  void _load() => _future = ApiService.get('/discipline/incidents',
    queryParameters: {'studentId': widget.student.id}).then(_serviceList);

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Behaviour & Wellbeing')),
    body: FutureBuilder<List<Map<String, dynamic>>>(
      future: _future,
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) return const LoadingState();
        if (snapshot.hasError) return ErrorState(
          message: snapshot.error is ApiException ? (snapshot.error as ApiException).message : 'School behaviour records could not be loaded.',
          onRetry: () => setState(_load));
        final incidents = snapshot.data ?? [];
        if (incidents.isEmpty) return const EmptyState(icon: Icons.favorite_border_rounded,
          title: 'No behaviour records', message: 'No school behaviour records were returned for this child.');
        return ListView(padding: const EdgeInsets.all(16), children: incidents.map((incident) {
          final date = DateTime.tryParse((incident['incidentDate'] ?? '').toString());
          final severity = (incident['severity'] ?? 'INFO').toString().toUpperCase();
          final color = severity == 'CRITICAL' || severity == 'HIGH' ? AppTheme.coral : AppTheme.amber;
          final tint = severity == 'CRITICAL' || severity == 'HIGH' ? AppTheme.coralSoft : AppTheme.amberSoft;
          return Padding(padding: const EdgeInsets.only(bottom: 10), child: ParentCard(child: Column(
            crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Expanded(child: Text((incident['title'] ?? 'School record').toString(),
                  style: const TextStyle(color: AppTheme.ink, fontWeight: FontWeight.w800, fontSize: 13))),
                StatusPill(severity, color: color, background: tint),
              ]),
              const SizedBox(height: 6),
              Text(date == null ? 'Date not provided' : DateFormat('d MMM yyyy').format(date),
                style: const TextStyle(color: AppTheme.mutedInk, fontSize: 10)),
              const SizedBox(height: 8),
              Text((incident['description'] ?? '').toString(),
                style: const TextStyle(color: AppTheme.secondaryInk, fontSize: 11, height: 1.45)),
              const SizedBox(height: 8),
              Text('Status: ${(incident['status'] ?? 'Recorded').toString().replaceAll('_', ' ')}',
                style: const TextStyle(color: AppTheme.secondaryInk, fontSize: 10, fontWeight: FontWeight.w700)),
            ],
          )));
        }).toList());
      },
    ),
  );
}

class _InfoLine extends StatelessWidget {
  final String label; final String value;
  const _InfoLine({required this.label, required this.value});
  @override
  Widget build(BuildContext context) => Padding(padding: const EdgeInsets.only(bottom: 8), child: Row(children: [
    Expanded(child: Text(label, style: const TextStyle(color: AppTheme.secondaryInk, fontSize: 10))),
    Text(value, style: const TextStyle(color: AppTheme.ink, fontSize: 10, fontWeight: FontWeight.w800)),
  ]));
}
