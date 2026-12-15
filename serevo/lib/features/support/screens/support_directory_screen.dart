import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:url_launcher/url_launcher.dart';

import 'package:serevo/core/constants/app_constants.dart';
import 'package:serevo/features/emergency/providers/emergency_provider.dart';
import 'package:serevo/shared/widgets/index.dart';
import 'package:serevo/theme/serevo_colors.dart';

class SupportDirectoryScreen extends ConsumerWidget {
  const SupportDirectoryScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final contactsAsync = ref.watch(emergencyContactsProvider);
    final theme = Theme.of(context);

    return Scaffold(
      backgroundColor: theme.scaffoldBackgroundColor,
      appBar: SerevoAppBar(
        title: 'Support',
        fallbackBackLocation: '/home',
        actions: [
          IconButton(
            icon: const Icon(
              Icons.health_and_safety_rounded,
              color: SerevoColors.danger,
            ),
            tooltip: 'Urgent help',
            onPressed: () => context.push('/emergency'),
          ),
          IconButton(
            icon: const Icon(Icons.settings_outlined),
            tooltip: 'Settings',
            onPressed: () => context.push('/settings'),
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 96),
        children: [
          _SupportHeader(
            onCounselor: () => context.push('/talk-to-counselor'),
            onEmergency: () => context.push('/emergency'),
          ),
          const SizedBox(height: 22),

          // ── 1. Counsellor Requests ─────────────────────────────────
          const SoftSectionHeader(
            title: 'Counsellor requests',
            subtitle:
                'Reach a trained human counsellor in the way that feels safest.',
          ),
          const SizedBox(height: 12),
          AdaptiveToolGrid(
            children: [
              _SupportAction(
                icon: Icons.support_agent_rounded,
                title: 'Talk to a counsellor',
                subtitle: 'Request a chat',
                color: SerevoColors.primaryDim,
                onTap: () => context.push('/talk-to-counselor'),
              ),
              _SupportAction(
                icon: Icons.chat_bubble_rounded,
                title: 'Leave a message',
                subtitle: 'Counsellor replies later',
                color: SerevoColors.secondaryDim,
                onTap: () =>
                    context.push('/counselor-request?method=leave_message'),
              ),
              _SupportAction(
                icon: Icons.mic_rounded,
                title: 'Send voice note',
                subtitle: 'Share a voice recording',
                color: SerevoColors.lavender,
                onTap: () =>
                    context.push('/counselor-request?method=voice_note'),
              ),
              _SupportAction(
                icon: Icons.call_rounded,
                title: 'Request callback',
                subtitle: 'Safe phone number needed',
                color: SerevoColors.blush,
                onTap: () => context.push('/counselor-request?method=callback'),
              ),
            ],
          ),
          const SizedBox(height: 12),
          OutlinedButton.icon(
            onPressed: () => context.push('/case-history'),
            icon: const Icon(Icons.folder_shared_rounded),
            label: const Text('My requests and replies'),
          ),
          const SizedBox(height: 26),

          // ── 2. Community Links ─────────────────────────────────────
          const SoftSectionHeader(
            title: 'Community',
            subtitle: 'Peer spaces, stories, and facilitator-reviewed Q&A.',
          ),
          const SizedBox(height: 12),
          _UbuntuCirclesBanner(onTap: () => context.push('/circles')),
          const SizedBox(height: 12),
          AdaptiveToolGrid(
            children: [
              _SupportAction(
                icon: Icons.forum_rounded,
                title: 'Community Stories',
                subtitle: 'Solidarity & shared journeys',
                color: SerevoColors.lemon,
                onTap: () => context.push('/community'),
              ),
              _SupportAction(
                icon: Icons.collections_outlined,
                title: 'More Than Words',
                subtitle: 'Creative expression space',
                color: SerevoColors.primaryDim,
                onTap: () => context.push('/more-than-words'),
              ),
              _SupportAction(
                icon: Icons.question_answer_rounded,
                title: 'Community Q&A',
                subtitle: 'Ask verified facilitators',
                color: SerevoColors.secondaryDim,
                onTap: () => context.push('/qa'),
              ),
            ],
          ),
          const SizedBox(height: 26),

          // ── 3. Resources & Saved Items ─────────────────────────────
          const SoftSectionHeader(
            title: 'Resources',
            subtitle: 'Self-care guides, SRHR information, and offline saves.',
          ),
          const SizedBox(height: 12),
          AdaptiveToolGrid(
            children: [
              _SupportAction(
                icon: Icons.menu_book_rounded,
                title: 'Resource Library',
                subtitle: 'Articles & self-care guides',
                color: SerevoColors.mint,
                onTap: () => context.push('/resources'),
              ),
              _SupportAction(
                icon: Icons.bookmark_rounded,
                title: 'Saved Bookmarks',
                subtitle: 'Offline resources & tips',
                color: SerevoColors.sky,
                onTap: () => context.push('/bookmarks'),
              ),
            ],
          ),
          const SizedBox(height: 26),

          // ── 4. Emergency Contacts ──────────────────────────────────
          const SoftSectionHeader(
            title: 'Emergency contacts',
            subtitle: 'Verified local helplines and emergency services.',
          ),
          const SizedBox(height: 12),
          contactsAsync.when(
            data: (response) {
              final categories = response.contacts.keys.toList();
              if (categories.isEmpty) {
                return const _SupportEmpty(text: 'No support contacts found.');
              }

              return Column(
                children: [
                  for (final category in categories)
                    _ContactGroup(
                      title:
                          AppConstants
                              .emergencyCategoryDisplayNames[category] ??
                          category.toUpperCase(),
                      contacts: response.contacts[category]!,
                    ),
                ],
              );
            },
            loading: () => const Padding(
              padding: EdgeInsets.all(24),
              child: Center(child: CircularProgressIndicator()),
            ),
            error: (_, _) => TextButton.icon(
              onPressed: () => ref.invalidate(emergencyContactsProvider),
              icon: const Icon(Icons.refresh),
              label: const Text('Could not load contacts. Try again'),
            ),
          ),
        ],
      ),
    );
  }
}

class _SupportHeader extends StatelessWidget {
  final VoidCallback onCounselor;
  final VoidCallback onEmergency;

  const _SupportHeader({required this.onCounselor, required this.onEmergency});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final isDark = theme.brightness == Brightness.dark;

    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: scheme.surface,
        borderRadius: BorderRadius.circular(24),
        border: Border.all(color: scheme.outlineVariant, width: 1.1),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 48,
                height: 48,
                decoration: BoxDecoration(
                  color: scheme.primary.withValues(alpha: isDark ? 0.2 : 0.12),
                  borderRadius: BorderRadius.circular(16),
                ),
                child: Icon(
                  Icons.volunteer_activism_rounded,
                  color: scheme.primary,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Text(
                  'How can we help?',
                  style: theme.textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.w900,
                    height: 1.2,
                    color: scheme.onSurface,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          Wrap(
            spacing: 10,
            runSpacing: 8,
            children: [
              FilledButton.icon(
                onPressed: onCounselor,
                icon: const Icon(Icons.support_agent_rounded, size: 18),
                label: const Text('Counsellor'),
              ),
              OutlinedButton.icon(
                onPressed: onEmergency,
                style: OutlinedButton.styleFrom(
                  foregroundColor: isDark
                      ? const Color(0xFFFFB4C0)
                      : const Color(0xFFBE123C),
                  side: BorderSide(
                    color: SerevoColors.danger.withValues(alpha: 0.45),
                  ),
                ),
                icon: const Icon(Icons.health_and_safety_rounded, size: 18),
                label: const Text('Urgent help'),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _SupportAction extends StatelessWidget {
  final IconData icon;
  final String title;
  final String subtitle;
  final Color color;
  final VoidCallback onTap;

  const _SupportAction({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.color,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final isDark = theme.brightness == Brightness.dark;

    final cardBg = isDark ? scheme.surfaceContainerHigh : color;
    final iconColor = isDark ? scheme.primary : SerevoColors.primaryDark;
    final titleColor = isDark ? scheme.onSurface : SerevoColors.charcoal;
    final subtitleColor = isDark
        ? scheme.onSurfaceVariant
        : SerevoColors.charcoalSoft;

    return Material(
      color: cardBg,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(20),
        side: BorderSide(
          color: isDark
              ? color.withValues(alpha: 0.3)
              : scheme.outlineVariant.withValues(alpha: 0.7),
          width: 1.1,
        ),
      ),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(20),
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 118),
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  width: 38,
                  height: 38,
                  decoration: BoxDecoration(
                    color: isDark
                        ? scheme.surfaceContainerHighest
                        : Colors.white.withValues(alpha: 0.85),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Icon(icon, size: 20, color: iconColor),
                ),
                const SizedBox(height: 14),
                Text(
                  title,
                  style: theme.textTheme.titleSmall?.copyWith(
                    fontWeight: FontWeight.w900,
                    color: titleColor,
                    height: 1.15,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  subtitle,
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: subtitleColor,
                    fontWeight: FontWeight.w600,
                    height: 1.25,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _ContactGroup extends StatelessWidget {
  final String title;
  final List<dynamic> contacts;

  const _ContactGroup({required this.title, required this.contacts});

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(20),
        side: BorderSide(color: scheme.outlineVariant),
      ),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              title,
              style: Theme.of(
                context,
              ).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w900),
            ),
            const SizedBox(height: 8),
            for (final contact in contacts)
              ExpansionTile(
                tilePadding: EdgeInsets.zero,
                title: Text(
                  contact.name,
                  style: const TextStyle(fontWeight: FontWeight.w700),
                ),
                subtitle: Text(contact.phoneNumber),
                trailing: IconButton(
                  icon: const Icon(
                    Icons.call_rounded,
                    color: SerevoColors.success,
                  ),
                  tooltip: 'Call',
                  onPressed: () => _makePhoneCall(contact.phoneNumber),
                ),
                children: [
                  Padding(
                    padding: const EdgeInsets.only(bottom: 16.0),
                    child: Align(
                      alignment: Alignment.centerLeft,
                      child: Text(
                        contact.description,
                        style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                          color: scheme.onSurfaceVariant,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
          ],
        ),
      ),
    );
  }

  Future<void> _makePhoneCall(String phoneNumber) async {
    final uri = Uri(scheme: 'tel', path: phoneNumber);
    if (await canLaunchUrl(uri)) {
      await launchUrl(uri);
    }
  }
}

class _SupportEmpty extends StatelessWidget {
  final String text;

  const _SupportEmpty({required this.text});

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Row(
          children: [
            const Icon(Icons.info_outline_rounded),
            const SizedBox(width: 10),
            Expanded(child: Text(text)),
          ],
        ),
      ),
    );
  }
}

// ─── Ubuntu Circles banner ────────────────────────────────────────────────────
class _UbuntuCirclesBanner extends StatelessWidget {
  final VoidCallback onTap;

  const _UbuntuCirclesBanner({required this.onTap});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    final bannerBg = isDark
        ? const Color(0xFF261D33)
        : SerevoColors.secondaryDim;
    final iconBg = isDark ? const Color(0xFF3E2C59) : SerevoColors.lavender;
    final primaryTextColor = isDark
        ? const Color(0xFFD6C7FF)
        : SerevoColors.secondary;
    final subtitleTextColor = isDark
        ? const Color(0xFFD6C7FF).withValues(alpha: 0.78)
        : SerevoColors.secondary.withValues(alpha: 0.78);

    return Material(
      color: bannerBg,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(20),
        side: BorderSide(
          color: primaryTextColor.withValues(alpha: isDark ? 0.3 : 0.16),
        ),
      ),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(20),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Row(
            children: [
              Container(
                width: 48,
                height: 48,
                decoration: BoxDecoration(
                  color: iconBg,
                  borderRadius: BorderRadius.circular(14),
                ),
                child: Icon(Icons.groups_rounded, color: primaryTextColor),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Ubuntu Circles',
                      style: theme.textTheme.titleSmall?.copyWith(
                        fontWeight: FontWeight.w900,
                        color: primaryTextColor,
                      ),
                    ),
                    const SizedBox(height: 3),
                    Text(
                      'Anonymous peer healing spaces for shared journeys',
                      style: theme.textTheme.bodySmall?.copyWith(
                        fontWeight: FontWeight.w600,
                        color: subtitleTextColor,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Icon(
                Icons.arrow_forward_ios_rounded,
                size: 16,
                color: primaryTextColor,
              ),
            ],
          ),
        ),
      ),
    );
  }
}
