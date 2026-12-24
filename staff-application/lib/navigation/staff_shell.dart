import 'package:flutter/material.dart';
import '../authentication/auth_models.dart';
import '../authorization/permission_service.dart';
import '../core/theme/app_theme.dart';
import '../features/modules/module_screens.dart';

class StaffShell extends StatefulWidget {
  final StaffUser user;
  final List<SchoolModuleEntitlement> entitlements;
  final Future<void> Function() onRefreshContext;
  final Future<void> Function() onLogout;

  const StaffShell({
    super.key,
    required this.user,
    required this.entitlements,
    required this.onRefreshContext,
    required this.onLogout,
  });

  @override
  State<StaffShell> createState() => _StaffShellState();
}

class _StaffShellState extends State<StaffShell> {
  int _tabIndex = 0;
  String _searchQuery = '';
  bool _refreshing = false;

  List<StaffModuleDescriptor> get _allowedModules =>
      PermissionService.visibleModules(
        user: widget.user,
        entitlements: widget.entitlements,
      );

  Future<void> _handleRefresh() async {
    setState(() => _refreshing = true);
    try {
      await widget.onRefreshContext();
    } finally {
      if (mounted) {
        setState(() => _refreshing = false);
      }
    }
  }

  void _openModule(StaffModuleDescriptor module) {
    final allowed = PermissionService.canAccessModule(
      user: widget.user,
      module: module,
      entitlements: widget.entitlements,
    );
    if (!allowed) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('${module.title} is disabled or not permitted for your role.'),
        ),
      );
      return;
    }
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => StaffModuleScreen(
          module: module,
          user: widget.user,
          entitlements: widget.entitlements,
          onRefreshContext: widget.onRefreshContext,
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final allowed = _allowedModules;

    return Scaffold(
      appBar: AppBar(
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              widget.user.schoolName ?? 'SSVM Staff Workspace',
              style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
            ),
            Text(
              '${widget.user.name} • ${widget.user.role}',
              style: const TextStyle(fontSize: 12, color: AppTheme.textSecondary),
            ),
          ],
        ),
        actions: [
          IconButton(
            key: const Key('refresh_context_button'),
            tooltip: 'Refresh Permissions & Modules',
            icon: _refreshing
                ? const SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Icon(Icons.sync),
            onPressed: _refreshing ? null : _handleRefresh,
          ),
        ],
      ),
      body: IndexedStack(
        index: _tabIndex,
        children: [
          _buildDashboardTab(allowed),
          _buildModulesTab(allowed),
          _buildAccountTab(allowed),
        ],
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tabIndex,
        onDestinationSelected: (idx) => setState(() => _tabIndex = idx),
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.dashboard_outlined),
            selectedIcon: Icon(Icons.dashboard),
            label: 'Dashboard',
          ),
          NavigationDestination(
            icon: Icon(Icons.apps_outlined),
            selectedIcon: Icon(Icons.apps),
            label: 'Modules',
          ),
          NavigationDestination(
            icon: Icon(Icons.person_outline),
            selectedIcon: Icon(Icons.person),
            label: 'Account',
          ),
        ],
      ),
    );
  }

  Widget _buildDashboardTab(List<StaffModuleDescriptor> allowed) {
    final quickModules = allowed
        .where((m) => m.id != StaffModuleId.dashboard)
        .take(6)
        .toList();

    return RefreshIndicator(
      onRefresh: _handleRefresh,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            color: AppTheme.primary,
            child: Padding(
              padding: const EdgeInsets.all(18),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Welcome, ${widget.user.name}',
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 18,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    'Employee ID: ${widget.user.employeeId ?? widget.user.email}',
                    style: const TextStyle(color: Colors.white70, fontSize: 13),
                  ),
                  const SizedBox(height: 12),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      _whiteChip('Role: ${widget.user.role}'),
                      _whiteChip('Authorized Modules: ${allowed.length}'),
                    ],
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 16),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              const Text(
                'Quick Access',
                style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
              ),
              TextButton(
                onPressed: () => setState(() => _tabIndex = 1),
                child: const Text('View All Modules'),
              ),
            ],
          ),
          const SizedBox(height: 8),
          if (quickModules.isEmpty)
            const Card(
              child: Padding(
                padding: EdgeInsets.all(20),
                child: Text(
                  'No operational modules are enabled for your account.',
                  style: TextStyle(color: AppTheme.textSecondary),
                ),
              ),
            )
          else
            GridView.builder(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                crossAxisCount: 2,
                crossAxisSpacing: 10,
                mainAxisSpacing: 10,
                childAspectRatio: 1.35,
              ),
              itemCount: quickModules.length,
              itemBuilder: (context, index) {
                final module = quickModules[index];
                return Card(
                  child: InkWell(
                    borderRadius: BorderRadius.circular(14),
                    onTap: () => _openModule(module),
                    child: Padding(
                      padding: const EdgeInsets.all(14),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Icon(module.icon, color: AppTheme.primary, size: 26),
                          Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                module.title,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  fontWeight: FontWeight.w700,
                                  fontSize: 13,
                                ),
                              ),
                              Text(
                                module.category,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  fontSize: 11,
                                  color: AppTheme.textSecondary,
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ),
                );
              },
            ),
        ],
      ),
    );
  }

  Widget _buildModulesTab(List<StaffModuleDescriptor> allowed) {
    final query = _searchQuery.trim().toLowerCase();
    final filtered = query.isEmpty
        ? allowed
        : allowed
            .where((m) =>
                m.title.toLowerCase().contains(query) ||
                m.category.toLowerCase().contains(query) ||
                m.subtitle.toLowerCase().contains(query))
            .toList();

    final grouped = <String, List<StaffModuleDescriptor>>{};
    for (final m in filtered) {
      grouped.putIfAbsent(m.category, () => []).add(m);
    }

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        TextField(
          key: const Key('module_search_field'),
          onChanged: (value) => setState(() => _searchQuery = value),
          decoration: const InputDecoration(
            hintText: 'Search authorized ERP modules...',
            prefixIcon: Icon(Icons.search),
          ),
        ),
        const SizedBox(height: 14),
        if (filtered.isEmpty)
          const Card(
            child: Padding(
              padding: EdgeInsets.all(24),
              child: Center(
                child: Text(
                  'No matching authorized modules found.',
                  style: TextStyle(color: AppTheme.textSecondary),
                ),
              ),
            ),
          )
        else
          for (final entry in grouped.entries) ...[
            Padding(
              padding: const EdgeInsets.only(top: 6, bottom: 8),
              child: Text(
                entry.key.toUpperCase(),
                style: const TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.w700,
                  letterSpacing: 0.8,
                  color: AppTheme.textSecondary,
                ),
              ),
            ),
            for (final module in entry.value)
              Card(
                margin: const EdgeInsets.only(bottom: 8),
                child: ListTile(
                  key: Key('module_tile_${module.id.name}'),
                  leading: CircleAvatar(
                    backgroundColor: AppTheme.primary.withValues(alpha: 0.1),
                    child: Icon(module.icon, color: AppTheme.primary, size: 20),
                  ),
                  title: Text(
                    module.title,
                    style: const TextStyle(fontWeight: FontWeight.w600),
                  ),
                  subtitle: Text(module.subtitle, style: const TextStyle(fontSize: 12)),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: () => _openModule(module),
                ),
              ),
          ],
      ],
    );
  }

  Widget _buildAccountTab(List<StaffModuleDescriptor> allowed) {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  widget.user.name,
                  style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 6),
                _infoRow('Employee ID', widget.user.employeeId ?? 'Not Assigned'),
                _infoRow('Email', widget.user.email),
                _infoRow('Role', widget.user.role),
                _infoRow('School', widget.user.schoolName ?? widget.user.schoolId ?? '-'),
                if (widget.user.permissionGroupName != null)
                  _infoRow('Permission Group', widget.user.permissionGroupName!),
                _infoRow('Accessible Modules', '${allowed.length}'),
              ],
            ),
          ),
        ),
        const SizedBox(height: 14),
        OutlinedButton.icon(
          onPressed: _refreshing ? null : _handleRefresh,
          icon: const Icon(Icons.sync),
          label: const Text('Refresh Permissions & Entitlements'),
        ),
        const SizedBox(height: 10),
        ElevatedButton.icon(
          key: const Key('sign_out_button'),
          style: ElevatedButton.styleFrom(backgroundColor: AppTheme.danger),
          onPressed: widget.onLogout,
          icon: const Icon(Icons.logout),
          label: const Text('Sign Out'),
        ),
      ],
    );
  }

  Widget _whiteChip(String text) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: Colors.white.withValues(alpha: 0.16),
        borderRadius: BorderRadius.circular(20),
      ),
      child: Text(
        text,
        style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w600),
      ),
    );
  }

  Widget _infoRow(String label, String value) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        children: [
          SizedBox(
            width: 130,
            child: Text(
              label,
              style: const TextStyle(color: AppTheme.textSecondary, fontSize: 13),
            ),
          ),
          Expanded(
            child: Text(
              value,
              style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
            ),
          ),
        ],
      ),
    );
  }
}
