import '../../../core/services/reminder.dart';
import 'dart:io';
import 'package:path_provider/path_provider.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:serevo/shared/widgets/index.dart';
import 'package:serevo/theme/night_mode_provider.dart';
import '../../../core/constants/app_constants.dart';
import '../../../core/services/api_service.dart';
import '../../../core/services/local_database_service.dart';

class SettingsScreen extends ConsumerStatefulWidget {
  const SettingsScreen({super.key});

  @override
  ConsumerState<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends ConsumerState<SettingsScreen> {
  bool _dailyReminder = false;
  bool _quickExitEnabled = true;
  bool _anonymousAnalytics = true;
  String _trustedName = '';
  String _trustedPhone = '';

  @override
  void initState() {
    super.initState();
    _loadSettings();
  }

  Future<void> _loadSettings() async {
    final prefs = await SharedPreferences.getInstance();
    if (!mounted) return;
    setState(() {
      _dailyReminder =
          prefs.getBool(AppConstants.enableNotificationsKey) ?? false;
      _quickExitEnabled =
          prefs.getBool(AppConstants.quickExitEnabledKey) ?? true;
      _anonymousAnalytics =
          prefs.getBool(AppConstants.dataCollectionKey) ?? true;
      _trustedName = prefs.getString('trusted_contact_name') ?? '';
      _trustedPhone = prefs.getString('trusted_contact_phone') ?? '';
    });
  }

  Future<void> _setBool(String key, bool value) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(key, value);
  }

  Future<void> _showTrustedContactDialog(BuildContext context) async {
    final nameController = TextEditingController(text: _trustedName);
    final phoneController = TextEditingController(text: _trustedPhone);

    await showDialog<void>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Trusted Contact'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: nameController,
              decoration: const InputDecoration(
                labelText: 'Name',
                hintText: 'e.g. Auntie Grace',
              ),
              textCapitalization: TextCapitalization.words,
            ),
            const SizedBox(height: 12),
            TextField(
              controller: phoneController,
              decoration: const InputDecoration(
                labelText: 'Phone number',
                hintText: 'e.g. +263 77 123 4567',
              ),
              keyboardType: TextInputType.phone,
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () async {
              final name = nameController.text.trim();
              final phone = phoneController.text.trim();
              final messenger = ScaffoldMessenger.of(context);
              final prefs = await SharedPreferences.getInstance();
              await prefs.setString('trusted_contact_name', name);
              await prefs.setString('trusted_contact_phone', phone);
              if (!mounted) return;
              setState(() {
                _trustedName = name;
                _trustedPhone = phone;
              });
              if (dialogContext.mounted) Navigator.pop(dialogContext);
              messenger.showSnackBar(
                const SnackBar(
                  content: Text('Trusted contact saved.'),
                  behavior: SnackBarBehavior.floating,
                  duration: Duration(seconds: 2),
                ),
              );
            },
            child: const Text('Save'),
          ),
        ],
      ),
    );

    nameController.dispose();
    phoneController.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final currentThemeMode = ref.watch(themeModeProvider);

    return Scaffold(
      appBar: const SerevoAppBar(
        title: 'Settings',
        fallbackBackLocation: '/home',
      ),
      body: ListView(
        padding: const EdgeInsets.all(AppConstants.spacingMedium),
        children: [
          _buildSettingsSection(context, 'Appearance', [
            Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Text(
                    'Theme',
                    style: TextStyle(fontWeight: FontWeight.w700),
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 8,
                    runSpacing: 4,
                    children: [
                      for (final option in ThemeMode.values)
                        ChoiceChip(
                          label: Text(switch (option) {
                            ThemeMode.light => 'Light',
                            ThemeMode.dark => 'Dark',
                            ThemeMode.system => 'System',
                          }),
                          selected: option == currentThemeMode,
                          onSelected: (_) => ref
                              .read(themeModeProvider.notifier)
                              .setThemeMode(option),
                        ),
                    ],
                  ),
                ],
              ),
            ),
            _buildSettingsItem(
              context,
              'Language (English, chiShona, isiNdebele)',
              Icons.language_rounded,
              () => context.push('/language'),
            ),
          ]),
          _buildSettingsSection(context, 'Privacy & Security', [
            _buildSettingsItem(
              context,
              'Security & Biometrics',
              Icons.fingerprint_rounded,
              () => context.push('/profile-safety'),
            ),
            _buildSettingsItem(
              context,
              'Privacy Center',
              Icons.lock_rounded,
              () => context.push('/settings/privacy'),
            ),
            SwitchListTile(
              secondary: const Icon(Icons.exit_to_app_rounded),
              title: const Text('Quick Exit'),
              subtitle: const Text(
                'Keep the private exit button available on sensitive screens.',
              ),
              value: _quickExitEnabled,
              onChanged: (value) async {
                setState(() => _quickExitEnabled = value);
                await _setBool(AppConstants.quickExitEnabledKey, value);
                if (context.mounted) {
                  _showSaved(
                    context,
                    message: value
                        ? 'Quick exit enabled.'
                        : 'Quick exit disabled.',
                  );
                }
              },
            ),
            SwitchListTile(
              secondary: const Icon(Icons.analytics_outlined),
              title: const Text('Anonymous Product Analytics'),
              subtitle: const Text(
                'Help us improve crisis support without ever logging personal chats or journals.',
              ),
              value: _anonymousAnalytics,
              onChanged: (value) async {
                setState(() => _anonymousAnalytics = value);
                await _setBool(AppConstants.dataCollectionKey, value);
                if (context.mounted) {
                  _showSaved(
                    context,
                    message: value
                        ? 'Anonymous telemetry allowed.'
                        : 'Telemetry opted out.',
                  );
                }
              },
            ),
          ]),
          _buildSettingsSection(context, 'Trusted Contacts & Notifications', [
            ListTile(
              leading: const Icon(Icons.volunteer_activism_rounded),
              title: const Text('Trusted contact for check-ins'),
              subtitle: Text(
                _trustedName.isNotEmpty
                    ? '$_trustedName ($_trustedPhone)'
                    : 'Add someone you trust for quick check-in alerts',
              ),
              trailing: const Icon(Icons.edit_rounded),
              onTap: () => _showTrustedContactDialog(context),
            ),
            SwitchListTile(
              secondary: const Icon(Icons.notifications_active_outlined),
              title: const Text('Gentle Daily Reminder'),
              subtitle: const Text(
                'A quiet Android reminder around 7 pm Zimbabwe time.',
              ),
              value: _dailyReminder,
              onChanged: (value) async {
                try {
                  if (!await DailyReminder.set(value))
                    throw const FormatException();
                } catch (_) {
                  if (context.mounted)
                    _showSaved(
                      context,
                      message:
                          'Reminder was not updated. Check Android notification permissions.',
                    );
                  return;
                }
                if (!mounted) return;
                setState(() => _dailyReminder = value);
                await _setBool(AppConstants.enableNotificationsKey, value);
                if (context.mounted) {
                  _showSaved(
                    context,
                    message: value
                        ? 'Daily check-in reminders enabled.'
                        : 'Daily reminders disabled.',
                  );
                }
              },
            ),
          ]),
          _buildSettingsSection(context, 'Data & Controls', [
            _buildSettingsItem(
              context,
              'Organisation programmes',
              Icons.groups_outlined,
              () => context.push('/programmes'),
            ),
            _buildSettingsItem(
              context,
              'Saved Bookmarks',
              Icons.bookmark_border_rounded,
              () => context.push('/bookmarks'),
            ),
            _buildSettingsItem(
              context,
              'Personal account or staff sign-in',
              Icons.admin_panel_settings_outlined,
              () => context.push('/auth'),
            ),
            _buildSettingsItem(
              context,
              'Delete my account',
              Icons.delete_forever_outlined,
              () => _confirmDeleteAccount(context),
            ),
            _buildSettingsItem(
              context,
              'Export my support report',
              Icons.ios_share_rounded,
              () => _showInfo(
                context,
                title: 'Export support report',
                body:
                    'To request a copy of the information Serevo holds about you, ask your counsellor or email the support address listed on the Serevo store page.',
              ),
            ),
          ]),
          _buildSettingsSection(context, 'About', [
            _buildSettingsItem(
              context,
              'About Serevo',
              Icons.info_rounded,
              () => _showInfo(
                context,
                title: 'About Serevo',
                body:
                    'Serevo is a privacy-conscious mental health and SRHR support app. Emergency content works offline, and private journal/check-in data stays on your phone by default.',
              ),
            ),
            _buildSettingsItem(
              context,
              'Help & Support',
              Icons.help_rounded,
              () => context.push('/support'),
            ),
          ]),
        ],
      ),
    );
  }

  void _showSaved(BuildContext context, {String message = 'Setting saved'}) {
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(SnackBar(content: Text(message)));
  }

  Future<void> _confirmDeleteAccount(BuildContext context) async {
    final api = ApiService();
    final user = await api.getCurrentUser();
    final hasPassword = user != null && user['isGuest'] == false;
    final passwordController = TextEditingController();
    if (!context.mounted) return;

    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Delete your account?'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'This permanently deletes your Serevo account and the data linked to it: '
                'profile, AI chat history, counselling requests and messages, community posts, '
                'circle and programme memberships, trusted contact and notifications. '
                'All local mood, journal, recovery, voice entries and preferences on this device, including other local profiles, will also be erased.\n\n'
                'This cannot be undone.',
              ),
              if (hasPassword) ...[
                const SizedBox(height: 16),
                TextField(
                  controller: passwordController,
                  obscureText: true,
                  decoration: const InputDecoration(
                    labelText: 'Password',
                    border: OutlineInputBorder(),
                  ),
                ),
              ],
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: Colors.red.shade700),
            onPressed: () => Navigator.pop(dialogContext, true),
            child: const Text('Delete permanently'),
          ),
        ],
      ),
    );
    final password = passwordController.text;
    passwordController.dispose();
    if (confirmed != true || !context.mounted) return;

    final messenger = ScaffoldMessenger.of(context);
    final router = GoRouter.of(context);
    try {
      final token = await api.getCurrentToken();
      if (token != null && token.isNotEmpty) {
        await api.deleteAccount(password: hasPassword ? password : null);
      }
      await api.saveChatMemory({});
      try {
        await DailyReminder.set(false);
      } catch (_) {}
      final dir = await getApplicationDocumentsDirectory();
      await for (final file in dir.list(followLinks: false)) {
        if (file is File &&
            RegExp(
              r'^voice_journal_[0-9]+\.m4a$',
            ).hasMatch(file.uri.pathSegments.last))
          await file.delete();
      }
      await LocalDatabaseService().clearAll();
      final prefs = await SharedPreferences.getInstance();
      await prefs.clear();
      messenger.showSnackBar(
        const SnackBar(
          content: Text('Your account and data have been deleted.'),
        ),
      );
      router.go('/onboarding');
    } catch (e) {
      messenger.showSnackBar(
        SnackBar(
          content: Text(
            'Could not delete your account: ${'$e'.replaceFirst('ApiException: ', '')}',
          ),
        ),
      );
    }
  }

  void _showInfo(
    BuildContext context, {
    required String title,
    required String body,
  }) {
    showDialog<void>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(title),
        content: Text(body),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Close'),
          ),
        ],
      ),
    );
  }

  Widget _buildSettingsSection(
    BuildContext context,
    String title,
    List<Widget> children,
  ) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.all(AppConstants.spacingSmall),
          child: Text(
            title,
            style: Theme.of(context).textTheme.titleMedium?.copyWith(
              fontWeight: FontWeight.bold,
              color: Theme.of(context).colorScheme.primary,
            ),
          ),
        ),
        Card(child: Column(children: children)),
        const SizedBox(height: AppConstants.spacingMedium),
      ],
    );
  }

  Widget _buildSettingsItem(
    BuildContext context,
    String title,
    IconData icon,
    VoidCallback onTap,
  ) {
    return ListTile(
      leading: Icon(icon),
      title: Text(title),
      trailing: const Icon(Icons.chevron_right_rounded),
      onTap: onTap,
    );
  }
}
