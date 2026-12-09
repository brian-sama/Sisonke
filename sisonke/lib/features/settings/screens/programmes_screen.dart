import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:sisonke/core/services/api_service.dart';

class ProgrammesScreen extends StatefulWidget {
  const ProgrammesScreen({super.key});

  @override
  State<ProgrammesScreen> createState() => _ProgrammesScreenState();
}

class _ProgrammesScreenState extends State<ProgrammesScreen> {
  final api = ApiService();
  final code = TextEditingController();
  Map<String, dynamic>? workspace;
  bool busy = true;
  bool personal = false;
  bool provision = false;
  String? error;

  @override
  void initState() {
    super.initState();
    run(load);
  }

  @override
  void dispose() {
    code.dispose();
    super.dispose();
  }

  Future<void> load() async {
    final user = await api.getCurrentUser();
    personal = user != null && user['isGuest'] == false;
    provision =
        api.userHasRole(user, 'system-admin') ||
        api.userHasRole(user, 'super-admin');
    workspace = personal
        ? Map<String, dynamic>.from(await api.get('/programmes/mine') as Map)
        : null;
  }

  Future<void> run(Future<void> Function() action) async {
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await action();
    } catch (e) {
      if (mounted) setState(() => error = e.toString());
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<String?> prompt(String title) async {
    var value = '';
    return showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(title),
        content: TextField(
          autofocus: true,
          onChanged: (text) => value = text.trim(),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, value),
            child: const Text('Continue'),
          ),
        ],
      ),
    );
  }

  Future<void> join() async {
    final entered = code.text.trim();
    final item = await api.post('/programmes/preview', {'code': entered});
    if (!mounted) return;
    final agreed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Join ${item['programme']}?'),
        content: Text(
          "${item['organisation']} runs this programme.\n\n"
          "What ${item['organisation']} receives: that one more person joined (a member count) and, if reporting is enabled, quarterly totals of completed referrals. Totals from fewer than five people are withheld.\n\n"
          "What stays private: your journal, mood, chatbot and counselling history. Your email is shared only with a counsellor you choose to contact.\n\n"
          "You can leave at any time and keep your personal Serevo account.",
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Join programme'),
          ),
        ],
      ),
    );
    if (agreed != true) return;
    await api.post('/programmes/join', {
      'code': entered,
      'programmeId': item['id'],
    });
    if (mounted) code.clear();
    await load();
  }

  Future<void> requestContact(Map person) async {
    final consent = await showDialog<bool>(context: context, builder: (ctx) => AlertDialog(
      title: Text("Request contact from ${person['name']}?"),
      content: const Text('This programme counsellor will see your email to arrange support. Completed referrals may contribute to a quarterly programme total.'),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
        FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Share email and request contact')),
      ],
    ));
    if (consent != true) return;
    await api.post('/programmes/referrals', {'programmeId': person['programmeId'], 'counsellorId': person['id'], 'shareEmail': true});
    await load();
  }

  Future<void> reporting(Map programme, bool enable) async {
    final result = await api.post('/programmes/reporting', {'programmeId': programme['id'], 'enabled': enable});
    if (!mounted) return;
    await showDialog<void>(context: context, builder: (ctx) => AlertDialog(
      title: Text(enable ? 'Programme reporting credential' : 'Programme reporting disabled'),
      content: enable ? SelectableText("Give this credential to your Compass administrator. It reads the last completed quarter only. Totals below five distinct participants are suppressed.\n\n${result['token']}") : null,
      actions: [TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Close'))],
    ));
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Organisation programmes')),
    body: ListView(
      padding: const EdgeInsets.all(20),
      children: [
        if (busy) const LinearProgressIndicator(),
        if (error != null) ...[
          Text(
            error!,
            style: TextStyle(color: Theme.of(context).colorScheme.error),
          ),
          TextButton(
            onPressed: busy ? null : () => run(load),
            child: const Text('Reload'),
          ),
        ],
        if (!busy && !personal)
          TextButton(
            onPressed: () => context.push('/auth'),
            child: const Text('Sign in or create a personal account'),
          ),
        if (personal) ...[
          const Text(
            'You can use Serevo independently or join a programme at any time.',
          ),
          TextField(
            controller: code,
            decoration: const InputDecoration(
              labelText: 'Programme invitation code',
            ),
          ),
          FilledButton(
            onPressed: busy ? null : () => run(join),
            child: const Text('Review invitation'),
          ),
          for (final item in workspace?['joined'] ?? [])
            ListTile(
              title: Text(item['programme']),
              subtitle: Text(item['organisation']),
              trailing: TextButton(
                child: const Text('Leave'),
                onPressed: busy
                    ? null
                    : () => run(() async {
                        final leave = await showDialog<bool>(context: context, builder: (ctx) => AlertDialog(
                          title: Text("Leave ${item['programme']}?"),
                          content: const Text('Open contact requests are withdrawn. Your personal account and history are kept.'),
                          actions: [
                            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Stay')),
                            FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Leave programme')),
                          ],
                        ));
                        if (leave != true) return;
                        await api.post('/programmes/leave', {
                          'programmeId': item['id'],
                        });
                        await load();
                      }),
              ),
            ),
          for (final person in workspace?['counsellors'] ?? [])
            if (!(workspace?['requested'] as List? ?? []).any((item) => item['programmeId'] == person['programmeId']))
              TextButton(onPressed: busy ? null : () => run(() => requestContact(person)), child: Text("Request contact · ${person['name']}")),
          for (final item in workspace?['assigned'] ?? [])
            ListTile(title: Text(item['programme']), subtitle: SelectableText(item['contact']),
              trailing: TextButton(onPressed: busy ? null : () => run(() async {
                await api.post("/programmes/referrals/${item['id']}/complete", {});
                await load();
              }), child: const Text('Mark completed'))),
          if (provision)
            TextButton(
              child: const Text('Set up organisation'),
              onPressed: busy
                  ? null
                  : () => run(() async {
                      final name = await prompt('Organisation name');
                      if (name == null || name.isEmpty || !mounted) return;
                      final email = await prompt(
                        'Organisation owner account email',
                      );
                      if (email == null || email.isEmpty) return;
                      await api.post('/programmes/organisations', {
                        'name': name,
                        'ownerEmail': email,
                      });
                      await load();
                    }),
            ),
          for (final org in workspace?['owned'] ?? [])
            TextButton(
              child: Text('Create programme for ${org['name']}'),
              onPressed: busy
                  ? null
                  : () => run(() async {
                      final name = await prompt('Programme name');
                      if (name == null || name.isEmpty) return;
                      await api.post('/programmes/create', {
                        'name': name,
                        'organisationId': org['id'],
                      });
                      await load();
                    }),
            ),
          for (final item in workspace?['managed'] ?? [])
            ListTile(
              title: Text("${item['organisation']} · ${item['programme']}"),
              subtitle: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                SelectableText("Invitation code: ${item['code']}"),
                Text("Members: ${item['members']}"),
                for (final person in (item['counsellors'] as List? ?? []))
                  Row(children: [
                    Expanded(child: Text("Counsellor: ${person['name']}")),
                    TextButton(onPressed: busy ? null : () => run(() async {
                      await api.post('/programmes/counsellors/remove', {'programmeId': item['id'], 'userId': person['id']});
                      await load();
                    }), child: const Text('Remove')),
                  ]),
                TextButton(child: const Text('Assign programme counsellor'), onPressed: busy ? null : () => run(() async {
                  final email = await prompt('Counsellor account email');
                  if (email == null || email.isEmpty) return;
                  await api.post('/programmes/counsellors', {'programmeId': item['id'], 'email': email});
                  await load();
                })),
                TextButton(child: const Text('Issue new reporting credential'), onPressed: busy ? null : () => run(() => reporting(item, true))),
                TextButton(child: const Text('Disable reporting'), onPressed: busy ? null : () => run(() => reporting(item, false))),
              ]),
            ),
        ],
      ],
    ),
  );
}
