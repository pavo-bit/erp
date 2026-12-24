import 'package:flutter/material.dart';
import '../../authentication/auth_models.dart';
import '../../authorization/permission_service.dart';
import '../../core/theme/app_theme.dart';
import '../../network/api_client.dart';

class StaffModuleScreen extends StatefulWidget {
  final StaffModuleDescriptor module;
  final StaffUser user;
  final List<SchoolModuleEntitlement> entitlements;
  final Future<void> Function() onRefreshContext;

  const StaffModuleScreen({
    super.key,
    required this.module,
    required this.user,
    required this.entitlements,
    required this.onRefreshContext,
  });

  @override
  State<StaffModuleScreen> createState() => _StaffModuleScreenState();
}

class _StaffModuleScreenState extends State<StaffModuleScreen> {
  final TextEditingController _searchController = TextEditingController();
  bool _loading = true;
  String? _error;
  bool _moduleDisabledError = false;
  List<Map<String, dynamic>> _items = const [];
  Map<String, dynamic> _summary = const {};

  @override
  void initState() {
    super.initState();
    _loadData();
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  bool get _hasAccess => PermissionService.canAccessModule(
        user: widget.user,
        module: widget.module,
        entitlements: widget.entitlements,
      );

  Future<void> _loadData() async {
    if (!_hasAccess) {
      setState(() {
        _loading = false;
        _error = 'You do not have permission or module entitlement for ${widget.module.title}.';
      });
      return;
    }

    setState(() {
      _loading = true;
      _error = null;
      _moduleDisabledError = false;
    });

    try {
      final query = _searchController.text.trim();
      final result = await _fetchForModule(widget.module.id, query);
      if (!mounted) return;
      setState(() {
        _items = result.items;
        _summary = result.summary;
        _loading = false;
      });
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _moduleDisabledError = e.statusCode == 403 &&
            (e.code == 'MODULE_DISABLED' || e.message.toLowerCase().contains('module'));
        _error = e.message;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = 'Failed to load ${widget.module.title}.';
      });
    }
  }

  Future<({List<Map<String, dynamic>> items, Map<String, dynamic> summary})> _fetchForModule(
    StaffModuleId id,
    String query,
  ) async {
    switch (id) {
      case StaffModuleId.dashboard:
        final stats = _asMap(await ApiClient.get('/stats'));
        final sessions = await ApiClient.get('/academic/sessions');
        final sessionList = _extractList(sessions);
        final active = sessionList.where((s) => s['isCurrent'] == true).toList();
        return (
          items: sessionList,
          summary: {
            ...stats,
            'activeSession': active.isNotEmpty ? active.first['name'] : 'Not Set',
          },
        );
      case StaffModuleId.students:
        final res = await ApiClient.get(
          '/students',
          query: query.isNotEmpty ? {'search': query, 'limit': 30} : {'limit': 30},
        );
        return (items: _extractList(res), summary: _asMap(res));
      case StaffModuleId.guardians:
        final res = await ApiClient.get('/guardians/match-reviews');
        return (items: _extractList(res), summary: _asMap(res));
      case StaffModuleId.admissions:
        final res = await ApiClient.get('/admissions');
        final batches = await ApiClient.get('/admin/admissions/bulk/batches');
        return (
          items: _extractList(res),
          summary: {'bulkBatches': _extractList(batches).length},
        );
      case StaffModuleId.sessions:
        final res = await ApiClient.get('/academic/sessions');
        return (items: _extractList(res), summary: _asMap(res));
      case StaffModuleId.classes:
        final res = await ApiClient.get('/academic/classes');
        return (items: _extractList(res), summary: _asMap(res));
      case StaffModuleId.promotion:
        final batches = await ApiClient.get('/academic/promote/batches');
        final policy = _asMap(await ApiClient.get('/academic/promotion-policy'));
        return (
          items: _extractList(batches),
          summary: {
            'policyVersion': policy['version'] ?? 1,
            'minPass%': policy['minimumPassingPercentage'] ?? 33,
            'webOnly': 'Bulk promotion runs in ERP Admin Web',
          },
        );
      case StaffModuleId.attendance:
        final res = await ApiClient.get('/attendance');
        return (items: _extractList(res), summary: _asMap(res));
      case StaffModuleId.exams:
        final res = await ApiClient.get('/exams');
        return (items: _extractList(res), summary: _asMap(res));
      case StaffModuleId.finance:
        final invoices = await ApiClient.get('/invoices');
        Map<String, dynamic> cash = const {};
        try {
          cash = _asMap(await ApiClient.get('/finance/cash/summary'));
        } catch (_) {}
        return (items: _extractList(invoices), summary: cash);
      case StaffModuleId.hrPayroll:
        final runs = await ApiClient.get('/hr/payroll/runs');
        final staff = await ApiClient.get('/hr/employees');
        return (
          items: _extractList(runs),
          summary: {'employees': _extractList(staff).length},
        );
      case StaffModuleId.transport:
        final routes = await ApiClient.get('/admin/transport/routes');
        final requests = await ApiClient.get('/admin/transport/requests');
        return (
          items: _extractList(routes),
          summary: {'pendingRequests': _extractList(requests).length},
        );
      case StaffModuleId.hostel:
        final rooms = await ApiClient.get('/ancillary/hostel/rooms');
        final requests = await ApiClient.get('/ancillary/hostel/requests');
        return (
          items: _extractList(rooms),
          summary: {'pendingRequests': _extractList(requests).length},
        );
      case StaffModuleId.library:
        final res = await ApiClient.get('/library/books');
        return (items: _extractList(res), summary: _asMap(res));
      case StaffModuleId.assets:
        final res = await ApiClient.get('/assets');
        return (items: _extractList(res), summary: _asMap(res));
      case StaffModuleId.notices:
        final res = await ApiClient.get('/notices');
        return (items: _extractList(res), summary: _asMap(res));
      case StaffModuleId.discipline:
        final res = await ApiClient.get('/discipline');
        return (items: _extractList(res), summary: _asMap(res));
      case StaffModuleId.documents:
        final res = await ApiClient.get('/documents/records');
        return (items: _extractList(res), summary: _asMap(res));
      case StaffModuleId.reports:
        final res = await ApiClient.get('/reports/overview');
        return (items: _extractList(res), summary: _asMap(res));
      case StaffModuleId.settings:
        final res = await ApiClient.get('/admin/saas-settings');
        return (items: _extractList(res), summary: _asMap(res));
    }
  }

  Map<String, dynamic> _asMap(dynamic payload) {
    if (payload is Map<String, dynamic>) return payload;
    if (payload is Map) return Map<String, dynamic>.from(payload);
    return const {};
  }

  List<Map<String, dynamic>> _extractList(dynamic payload) {
    if (payload is List) {
      return payload.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
    }
    if (payload is! Map) return const [];
    for (final key in const [
      'data',
      'items',
      'students',
      'sessions',
      'classes',
      'admissions',
      'batches',
      'runs',
      'routes',
      'rooms',
      'books',
      'assets',
      'notices',
      'records',
      'reviews',
      'invoices',
      'exams',
    ]) {
      final candidate = payload[key];
      if (candidate is List) {
        return candidate.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      }
    }
    return const [];
  }

  Future<void> _activateSession(String sessionId) async {
    try {
      await ApiClient.post('/academic/sessions/$sessionId/activate');
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Academic session activated.')),
      );
      await _loadData();
    } on ApiException catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(e.message)),
      );
    }
  }

  Future<void> _resolveGuardianReview(String reviewId, String action) async {
    try {
      await ApiClient.post(
        '/guardians/match-reviews/$reviewId/resolve',
        data: {'decision': action},
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Review marked as $action.')),
      );
      await _loadData();
    } on ApiException catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(e.message)),
      );
    }
  }

  Future<void> _openCreateSessionDialog() async {
    final nameCtrl = TextEditingController();
    final startCtrl = TextEditingController(text: '2026-04-01');
    final endCtrl = TextEditingController(text: '2027-03-31');
    final created = await showDialog<bool>(
      context: context,
      builder: (dialogCtx) {
        bool saving = false;
        String? dialogErr;
        return StatefulBuilder(
          builder: (context, setDialogState) => AlertDialog(
            title: const Text('Create Academic Session'),
            content: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: nameCtrl,
                  decoration: const InputDecoration(labelText: 'Session Name (e.g. 2027-2028)'),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: startCtrl,
                  decoration: const InputDecoration(labelText: 'Start Date (YYYY-MM-DD)'),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: endCtrl,
                  decoration: const InputDecoration(labelText: 'End Date (YYYY-MM-DD)'),
                ),
                if (dialogErr != null) ...[
                  const SizedBox(height: 8),
                  Text(dialogErr!, style: const TextStyle(color: AppTheme.danger, fontSize: 12)),
                ],
              ],
            ),
            actions: [
              TextButton(
                onPressed: saving ? null : () => Navigator.of(dialogCtx).pop(false),
                child: const Text('Cancel'),
              ),
              FilledButton(
                onPressed: saving
                    ? null
                    : () async {
                        if (nameCtrl.text.trim().isEmpty) {
                          setDialogState(() => dialogErr = 'Session name is required.');
                          return;
                        }
                        setDialogState(() {
                          saving = true;
                          dialogErr = null;
                        });
                        try {
                          await ApiClient.post('/academic/sessions', data: {
                            'name': nameCtrl.text.trim(),
                            'startDate': startCtrl.text.trim(),
                            'endDate': endCtrl.text.trim(),
                          });
                          if (dialogCtx.mounted) Navigator.of(dialogCtx).pop(true);
                        } on ApiException catch (e) {
                          setDialogState(() {
                            saving = false;
                            dialogErr = e.message;
                          });
                        }
                      },
                child: Text(saving ? 'Saving...' : 'Create'),
              ),
            ],
          ),
        );
      },
    );
    nameCtrl.dispose();
    startCtrl.dispose();
    endCtrl.dispose();
    if (created == true && mounted) await _loadData();
  }

  Future<void> _openRecordAttendanceDialog() async {
    final studentIdCtrl = TextEditingController();
    String status = 'PRESENT';
    final saved = await showDialog<bool>(
      context: context,
      builder: (dialogCtx) {
        bool saving = false;
        String? dialogErr;
        return StatefulBuilder(
          builder: (context, setDialogState) => AlertDialog(
            title: const Text('Record Student Attendance'),
            content: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: studentIdCtrl,
                  decoration: const InputDecoration(labelText: 'Student ID'),
                ),
                const SizedBox(height: 10),
                DropdownButtonFormField<String>(
                  initialValue: status,
                  items: const [
                    DropdownMenuItem(value: 'PRESENT', child: Text('Present')),
                    DropdownMenuItem(value: 'ABSENT', child: Text('Absent')),
                    DropdownMenuItem(value: 'LATE', child: Text('Late')),
                  ],
                  onChanged: (v) {
                    if (v != null) setDialogState(() => status = v);
                  },
                  decoration: const InputDecoration(labelText: 'Status'),
                ),
                if (dialogErr != null) ...[
                  const SizedBox(height: 8),
                  Text(dialogErr!, style: const TextStyle(color: AppTheme.danger, fontSize: 12)),
                ],
              ],
            ),
            actions: [
              TextButton(
                onPressed: saving ? null : () => Navigator.of(dialogCtx).pop(false),
                child: const Text('Cancel'),
              ),
              FilledButton(
                onPressed: saving
                    ? null
                    : () async {
                        if (studentIdCtrl.text.trim().isEmpty) {
                          setDialogState(() => dialogErr = 'Student ID is required.');
                          return;
                        }
                        setDialogState(() {
                          saving = true;
                          dialogErr = null;
                        });
                        try {
                          await ApiClient.post('/attendance', data: {
                            'studentId': studentIdCtrl.text.trim(),
                            'status': status,
                            'date': DateTime.now().toIso8601String().split('T').first,
                          });
                          if (dialogCtx.mounted) Navigator.of(dialogCtx).pop(true);
                        } on ApiException catch (e) {
                          setDialogState(() {
                            saving = false;
                            dialogErr = e.message;
                          });
                        }
                      },
                child: Text(saving ? 'Saving...' : 'Submit'),
              ),
            ],
          ),
        );
      },
    );
    studentIdCtrl.dispose();
    if (saved == true && mounted) await _loadData();
  }

  Future<void> _openCreateNoticeDialog() async {
    final titleCtrl = TextEditingController();
    final contentCtrl = TextEditingController();
    final created = await showDialog<bool>(
      context: context,
      builder: (dialogCtx) {
        bool saving = false;
        String? dialogErr;
        return StatefulBuilder(
          builder: (context, setDialogState) {
            return AlertDialog(
              title: const Text('Publish School Notice'),
              content: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  TextField(
                    controller: titleCtrl,
                    decoration: const InputDecoration(labelText: 'Notice Title'),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: contentCtrl,
                    maxLines: 3,
                    decoration: const InputDecoration(labelText: 'Message'),
                  ),
                  if (dialogErr != null) ...[
                    const SizedBox(height: 8),
                    Text(dialogErr!, style: const TextStyle(color: AppTheme.danger, fontSize: 12)),
                  ],
                ],
              ),
              actions: [
                TextButton(
                  onPressed: saving ? null : () => Navigator.of(dialogCtx).pop(false),
                  child: const Text('Cancel'),
                ),
                FilledButton(
                  onPressed: saving
                      ? null
                      : () async {
                          if (titleCtrl.text.trim().isEmpty || contentCtrl.text.trim().isEmpty) {
                            setDialogState(() => dialogErr = 'Title and message are required.');
                            return;
                          }
                          setDialogState(() {
                            saving = true;
                            dialogErr = null;
                          });
                          try {
                            await ApiClient.post(
                              '/notices',
                              data: {
                                'title': titleCtrl.text.trim(),
                                'content': contentCtrl.text.trim(),
                              },
                            );
                            if (dialogCtx.mounted) Navigator.of(dialogCtx).pop(true);
                          } on ApiException catch (e) {
                            setDialogState(() {
                              saving = false;
                              dialogErr = e.message;
                            });
                          }
                        },
                  child: Text(saving ? 'Saving...' : 'Publish'),
                ),
              ],
            );
          },
        );
      },
    );
    titleCtrl.dispose();
    contentCtrl.dispose();
    if (created == true && mounted) {
      await _loadData();
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(widget.module.title),
        actions: [
          if (widget.module.id == StaffModuleId.sessions && _hasAccess)
            IconButton(
              tooltip: 'Create Session',
              icon: const Icon(Icons.add_circle_outline),
              onPressed: _openCreateSessionDialog,
            ),
          if (widget.module.id == StaffModuleId.attendance && _hasAccess)
            IconButton(
              tooltip: 'Record Attendance',
              icon: const Icon(Icons.add_circle_outline),
              onPressed: _openRecordAttendanceDialog,
            ),
          if (widget.module.id == StaffModuleId.notices && _hasAccess)
            IconButton(
              tooltip: 'Publish Notice',
              icon: const Icon(Icons.add_circle_outline),
              onPressed: _openCreateNoticeDialog,
            ),
          IconButton(
            tooltip: 'Refresh',
            icon: const Icon(Icons.refresh),
            onPressed: () async {
              await widget.onRefreshContext();
              await _loadData();
            },
          ),
        ],
      ),
      body: !_hasAccess ? _buildAccessDenied() : _buildBody(),
    );
  }

  Widget _buildAccessDenied() {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(Icons.lock_outline, size: 48, color: AppTheme.danger),
            const SizedBox(height: 12),
            const Text(
              'Access Restricted',
              style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 8),
            Text(
              _error ?? 'This module is disabled or not permitted for your account.',
              textAlign: TextAlign.center,
              style: const TextStyle(color: AppTheme.textSecondary),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildBody() {
    return RefreshIndicator(
      onRefresh: _loadData,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (widget.module.id == StaffModuleId.students) ...[
            TextField(
              controller: _searchController,
              onSubmitted: (_) => _loadData(),
              decoration: InputDecoration(
                hintText: 'Search by name or admission number...',
                prefixIcon: const Icon(Icons.search),
                suffixIcon: IconButton(
                  icon: const Icon(Icons.arrow_forward),
                  onPressed: _loadData,
                ),
              ),
            ),
            const SizedBox(height: 14),
          ],
          if (_summary.isNotEmpty) ...[
            _buildSummaryCard(),
            const SizedBox(height: 14),
          ],
          if (_loading)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 48),
              child: Center(child: CircularProgressIndicator()),
            )
          else if (_error != null)
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Icon(
                          _moduleDisabledError ? Icons.block : Icons.warning_amber_rounded,
                          color: AppTheme.danger,
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            _moduleDisabledError ? 'Module Disabled for School' : 'Request Failed',
                            style: const TextStyle(
                              fontWeight: FontWeight.w700,
                              color: AppTheme.danger,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    Text(_error!, style: const TextStyle(color: AppTheme.textSecondary)),
                    const SizedBox(height: 12),
                    OutlinedButton(onPressed: _loadData, child: const Text('Retry')),
                  ],
                ),
              ),
            )
          else if (_items.isEmpty)
            const Card(
              child: Padding(
                padding: EdgeInsets.all(24),
                child: Center(
                  child: Text(
                    'No records found for this module.',
                    style: TextStyle(color: AppTheme.textSecondary),
                  ),
                ),
              ),
            )
          else
            ..._items.map(_buildItemCard),
        ],
      ),
    );
  }

  Widget _buildSummaryCard() {
    final entries = _summary.entries
        .where((e) => e.value is num || e.value is String || e.value is bool)
        .take(4)
        .toList();
    if (entries.isEmpty) return const SizedBox.shrink();

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Wrap(
          spacing: 16,
          runSpacing: 10,
          children: entries.map((e) {
            return Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  e.key,
                  style: const TextStyle(fontSize: 11, color: AppTheme.textSecondary),
                ),
                Text(
                  e.value.toString(),
                  style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
                ),
              ],
            );
          }).toList(),
        ),
      ),
    );
  }

  Widget _buildItemCard(Map<String, dynamic> item) {
    final title = (item['name'] ??
            item['fullName'] ??
            item['title'] ??
            item['monthYear'] ??
            item['routeName'] ??
            item['roomNumber'] ??
            item['invoiceNumber'] ??
            item['admissionNumber'] ??
            item['id'] ??
            'Record')
        .toString();

    final subtitleParts = <String>[
      if (item['admissionNumber'] != null) 'Adm: ${item['admissionNumber']}',
      if (item['status'] != null) 'Status: ${item['status']}',
      if (item['email'] != null) item['email'].toString(),
      if (item['isCurrent'] == true) 'Active Session',
      if (item['className'] != null) item['className'].toString(),
      if (item['createdAt'] != null) item['createdAt'].toString().split('T').first,
    ];

    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      child: ListTile(
        title: Text(title, style: const TextStyle(fontWeight: FontWeight.w600)),
        subtitle: subtitleParts.isNotEmpty ? Text(subtitleParts.join(' • ')) : null,
        trailing: _buildTrailingAction(item),
      ),
    );
  }

  Widget? _buildTrailingAction(Map<String, dynamic> item) {
    final id = item['id']?.toString();
    if (id == null || id.isEmpty) return null;

    if (widget.module.id == StaffModuleId.sessions && item['isCurrent'] != true) {
      return TextButton(
        onPressed: () => _activateSession(id),
        child: const Text('Activate'),
      );
    }

    if (widget.module.id == StaffModuleId.guardians &&
        (item['status']?.toString().toUpperCase() == 'PENDING')) {
      return Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          IconButton(
            tooltip: 'Approve Link',
            icon: const Icon(Icons.check_circle_outline, color: AppTheme.success),
            onPressed: () => _resolveGuardianReview(id, 'APPROVE'),
          ),
          IconButton(
            tooltip: 'Reject Link',
            icon: const Icon(Icons.cancel_outlined, color: AppTheme.danger),
            onPressed: () => _resolveGuardianReview(id, 'REJECT'),
          ),
        ],
      );
    }

    return null;
  }
}
