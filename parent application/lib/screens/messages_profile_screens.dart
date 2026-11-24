import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../core/services/api_service.dart';
import '../core/theme/app_theme.dart';
import '../models/user_model.dart';
import '../widgets/parent_components.dart';

List<Map<String, dynamic>> _messageList(dynamic value) {
  dynamic raw = value;
  if (raw is Map && raw['data'] is List) raw = raw['data'];
  if (raw is! List) return [];
  return raw.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
}
Map<String, dynamic> _messageMap(dynamic value) =>
    value is Map ? Map<String, dynamic>.from(value) : <String, dynamic>{};

class MessagesScreen extends StatefulWidget {
  const MessagesScreen({super.key});
  @override
  State<MessagesScreen> createState() => _MessagesScreenState();
}
class _MessagesScreenState extends State<MessagesScreen> {
  late Future<List<Map<String, dynamic>>> _future;
  @override
  void initState() { super.initState(); _load(); }
  void _load() => _future = ApiService.get('/messages/threads').then(_messageList);

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Private Messaging')),
    body: FutureBuilder<List<Map<String, dynamic>>>(
      future: _future,
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) return const LoadingState();
        if (snapshot.hasError) return ErrorState(
          message: snapshot.error is ApiException ? (snapshot.error as ApiException).message : 'Messages could not be loaded.',
          onRetry: () => setState(_load));
        final threads = snapshot.data ?? [];
        if (threads.isEmpty) return const EmptyState(icon: Icons.forum_outlined,
          title: 'No conversations yet', message: 'Conversations where you are an authorised participant will appear here.');
        return ListView(padding: const EdgeInsets.all(16), children: threads.map((thread) {
          final participants = thread['participants'] is List ? (thread['participants'] as List).whereType<Map>().toList() : <Map>[];
          final names = participants.map((p) => _messageMap(p['user'])['name']).whereType<String>().toSet().join(', ');
          final messages = thread['messages'] is List ? (thread['messages'] as List) : const [];
          final last = messages.isNotEmpty ? _messageMap(messages.first) : <String, dynamic>{};
          final updated = DateTime.tryParse((thread['updatedAt'] ?? '').toString());
          return Padding(padding: const EdgeInsets.only(bottom: 9), child: ParentCard(onTap: () {
            Navigator.of(context).push(MaterialPageRoute(builder: (_) => _MessageDetailScreen(thread: thread)));
          }, child: Row(children: [
            CircleAvatar(backgroundColor: AppTheme.lavenderSoft,
              child: const Icon(Icons.forum_outlined, color: AppTheme.lavender)),
            const SizedBox(width: 12),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text((thread['subject'] ?? 'Conversation').toString(),
                style: const TextStyle(color: AppTheme.ink, fontWeight: FontWeight.w800, fontSize: 12)),
              const SizedBox(height: 3),
              Text(names.isEmpty ? 'School conversation' : names,
                maxLines: 1, overflow: TextOverflow.ellipsis,
                style: const TextStyle(color: AppTheme.secondaryInk, fontSize: 10)),
              if ((last['content'] ?? '').toString().isNotEmpty)
                Text(last['content'].toString(), maxLines: 1, overflow: TextOverflow.ellipsis,
                  style: const TextStyle(color: AppTheme.mutedInk, fontSize: 10)),
            ])),
            if (updated != null) Text(DateFormat('d MMM').format(updated),
              style: const TextStyle(color: AppTheme.mutedInk, fontSize: 9)),
            const Icon(Icons.chevron_right_rounded, color: AppTheme.mutedInk),
          ])));
        }).toList());
      },
    ),
  );
}

class _MessageDetailScreen extends StatefulWidget {
  final Map<String, dynamic> thread;
  const _MessageDetailScreen({required this.thread});
  @override
  State<_MessageDetailScreen> createState() => _MessageDetailScreenState();
}
class _MessageDetailScreenState extends State<_MessageDetailScreen> {
  late Future<List<Map<String, dynamic>>> _future;
  @override
  void initState() { super.initState(); _load(); }
  void _load() => _future = ApiService.get('/messages/${widget.thread['id']}').then(_messageList);

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text((widget.thread['subject'] ?? 'Conversation').toString())),
    body: FutureBuilder<List<Map<String, dynamic>>>(
      future: _future,
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) return const LoadingState();
        if (snapshot.hasError) return ErrorState(
          message: snapshot.error is ApiException ? (snapshot.error as ApiException).message : 'Conversation could not be loaded.',
          onRetry: () => setState(_load));
        final messages = snapshot.data ?? [];
        if (messages.isEmpty) return const EmptyState(icon: Icons.chat_bubble_outline, title: 'No messages',
          message: 'This conversation does not contain messages yet.');
        return ListView(padding: const EdgeInsets.all(16), children: messages.map((message) {
          final sender = _messageMap(message['sender']);
          final sent = DateTime.tryParse((message['createdAt'] ?? '').toString());
          return Padding(padding: const EdgeInsets.only(bottom: 10), child: ParentCard(child: Column(
            crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Expanded(child: Text((sender['name'] ?? 'School user').toString(),
                  style: const TextStyle(color: AppTheme.forest, fontSize: 11, fontWeight: FontWeight.w800))),
                Text(sent == null ? '' : DateFormat('d MMM, h:mm a').format(sent),
                  style: const TextStyle(color: AppTheme.mutedInk, fontSize: 9)),
              ]),
              const SizedBox(height: 7),
              Text((message['content'] ?? '').toString(),
                style: const TextStyle(color: AppTheme.ink, fontSize: 12, height: 1.45)),
            ],
          )));
        }).toList());
      },
    ),
  );
}

class ProfileSettingsScreen extends StatelessWidget {
  final ParentUser user;
  final Future<void> Function() onLogout;
  const ProfileSettingsScreen({super.key, required this.user, required this.onLogout});

  Future<void> _confirmLogout(BuildContext context) async {
    final accepted = await showDialog<bool>(context: context, builder: (ctx) => AlertDialog(
      title: const Text('Sign out of SSVM Family?'),
      content: const Text('Your current device session will be ended. You will need to sign in again to view school information.'),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
        FilledButton(onPressed: () => Navigator.pop(ctx, true),
          style: FilledButton.styleFrom(backgroundColor: AppTheme.coral), child: const Text('Sign out')),
      ],
    ));
    if (accepted == true) {
      await onLogout();
      if (context.mounted) Navigator.of(context).popUntil((route) => route.isFirst);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Profile & Settings')),
    body: ListView(padding: const EdgeInsets.all(18), children: [
      ParentCard(child: Row(children: [
        CircleAvatar(radius: 31, backgroundColor: AppTheme.sage,
          child: Text(user.name.isEmpty ? 'P' : user.name[0].toUpperCase(),
            style: const TextStyle(color: AppTheme.forest, fontSize: 23, fontWeight: FontWeight.w900))),
        const SizedBox(width: 13),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(user.name, style: const TextStyle(color: AppTheme.ink, fontSize: 16, fontWeight: FontWeight.w900)),
          const SizedBox(height: 4),
          Text(user.email.isEmpty ? 'Email not available' : user.email,
            style: const TextStyle(color: AppTheme.secondaryInk, fontSize: 10)),
          if (user.phone != null && user.phone!.isNotEmpty)
            Text(user.phone!, style: const TextStyle(color: AppTheme.secondaryInk, fontSize: 10)),
        ])),
      ])),
      const SizedBox(height: 19),
      const SectionHeading('My Account'),
      _ProfileItem(icon: Icons.person_outline, title: 'Personal details', detail: 'Name, email and registered contact number'),
      _ProfileItem(icon: Icons.family_restroom, title: 'My family', detail: '${user.students.length} linked child/children'),
      _ProfileItem(icon: Icons.verified_user_outlined, title: 'Account security', detail: 'Protected by ERP authentication and secure session controls'),
      _ProfileItem(icon: Icons.privacy_tip_outlined, title: 'Privacy & access', detail: 'Child records are limited to verified guardian relationships'),
      const SizedBox(height: 18),
      const SectionHeading('App Preferences'),
      const ParentCard(child: Row(children: [
        Icon(Icons.palette_outlined, color: AppTheme.forest), SizedBox(width: 12),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('SSVM Forest & Ivory theme', style: TextStyle(color: AppTheme.ink, fontSize: 12, fontWeight: FontWeight.w800)),
          SizedBox(height: 3),
          Text('The selected school app design is active.', style: TextStyle(color: AppTheme.secondaryInk, fontSize: 10)),
        ])),
        StatusPill('ACTIVE', color: AppTheme.green, background: AppTheme.greenSoft),
      ])),
      const SizedBox(height: 18),
      const SectionHeading('Help & Support'),
      const ParentCard(child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Icon(Icons.support_agent_rounded, color: AppTheme.blue), SizedBox(width: 11),
        Expanded(child: Text('For mobile-number updates, child-link verification, password assistance or app access issues, contact your school office through its official contact channel.',
          style: TextStyle(color: AppTheme.secondaryInk, fontSize: 11, height: 1.5))),
      ])),
      const SizedBox(height: 22),
      OutlinedButton.icon(
        style: OutlinedButton.styleFrom(foregroundColor: AppTheme.coral, side: const BorderSide(color: AppTheme.coral)),
        onPressed: () => _confirmLogout(context),
        icon: const Icon(Icons.logout_rounded), label: const Text('Sign out of this device'),
      ),
      const SizedBox(height: 15),
      const Center(child: Text('SSVM Family · Parent Application',
        style: TextStyle(color: AppTheme.mutedInk, fontSize: 10))),
    ]),
  );
}

class _ProfileItem extends StatelessWidget {
  final IconData icon; final String title; final String detail;
  const _ProfileItem({required this.icon, required this.title, required this.detail});
  @override
  Widget build(BuildContext context) => Padding(padding: const EdgeInsets.only(bottom: 9),
    child: ParentCard(child: Row(children: [
      Icon(icon, color: AppTheme.forest, size: 20), const SizedBox(width: 11),
      Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(title, style: const TextStyle(color: AppTheme.ink, fontSize: 12, fontWeight: FontWeight.w800)),
        const SizedBox(height: 3),
        Text(detail, style: const TextStyle(color: AppTheme.secondaryInk, fontSize: 10)),
      ])),
      const Icon(Icons.chevron_right_rounded, color: AppTheme.mutedInk),
    ])),
  );
}
