import 'package:serevo/shared/widgets/serevo_mark.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:serevo/features/checkin/providers/mood_provider.dart';
import 'package:serevo/features/checkin/services/trigger_pattern_service.dart';
import 'package:serevo/shared/models/mood.dart';
import 'package:serevo/shared/widgets/index.dart';
import 'package:serevo/theme/serevo_colors.dart';

class HomeScreen extends ConsumerStatefulWidget {
  const HomeScreen({super.key});

  @override
  ConsumerState<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends ConsumerState<HomeScreen> {
  String _nickname = '';

  @override
  void initState() {
    super.initState();
    _loadUser();
  }

  Future<void> _loadUser() async {
    final prefs = await SharedPreferences.getInstance();
    if (!mounted) return;
    setState(() {
      currentCompanion.value = prefs.getString('user_persona') == 'male'
          ? 'Feelix'
          : 'Felicia';
      _nickname = prefs.getString('user_nickname') ?? '';
    });
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    final now = DateTime.now();
    final greeting = now.hour < 12
        ? 'Good morning'
        : now.hour < 18
        ? 'Good afternoon'
        : 'Good evening';
    final name = _nickname.trim();
    final moods = ref.watch(moodEntriesProvider);
    final cs = theme.colorScheme;
    final narrow =
        MediaQuery.sizeOf(context).width < 360 ||
        MediaQuery.textScalerOf(context).scale(14) > 17;
    return Scaffold(
      backgroundColor: theme.scaffoldBackgroundColor,
      appBar: AppBar(
        automaticallyImplyLeading: false,
        centerTitle: false,
        titleSpacing: 16,
        backgroundColor: theme.scaffoldBackgroundColor,
        title: Row(
          children: [
            const SerevoMark(size: 36, label: 'Serevo'),
            if (!narrow)
              const Flexible(
                child: Text(
                  ' Serevo',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontWeight: FontWeight.w800,
                    fontSize: 19,
                    letterSpacing: -.55,
                  ),
                ),
              ),
          ],
        ),
        actions: [
          if (narrow)
            IconButton(
              tooltip: 'Urgent help',
              icon: Icon(Icons.sos_rounded, color: cs.error),
              onPressed: () => context.push('/emergency'),
            )
          else
            TextButton.icon(
              onPressed: () => context.push('/emergency'),
              icon: const Icon(Icons.sos_rounded),
              style: TextButton.styleFrom(
                foregroundColor: isDark
                    ? const Color(0xffffb4c0)
                    : const Color(0xffad134c),
              ),
              label: const Text('Urgent help'),
            ),
          IconButton(
            tooltip: 'Notifications',
            onPressed: () => context.push('/notifications'),
            icon: const Icon(Icons.notifications_none_rounded),
          ),
          IconButton(
            tooltip: 'Settings',
            onPressed: () => context.push('/settings'),
            icon: const Icon(Icons.settings_outlined),
          ),
        ],
      ),
      body: SafeArea(
        child: Align(
          alignment: Alignment.topCenter,
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 680),
            child: ListView(
              padding: const EdgeInsets.fromLTRB(18, 10, 18, 32),
              children: [
                InkWell(
                  onTap: () async {
                    await context.push('/profile-safety');
                    if (mounted) await _loadUser();
                  },
                  borderRadius: BorderRadius.circular(18),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(vertical: 8),
                    child: Row(
                      children: [
                        Expanded(
                          child: Text(
                            name.isEmpty ? greeting : '$greeting, $name',
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontSize: 24,
                              fontWeight: FontWeight.w800,
                              letterSpacing: -.7,
                            ),
                          ),
                        ),
                        const SizedBox(width: 8),
                        const Icon(
                          Icons.account_circle_outlined,
                          semanticLabel: 'Profile and safety',
                          size: 26,
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                _conversationCard(context),
                const SizedBox(height: 16),
                _moodCheckinCard(context, moods, isDark),
                const SizedBox(height: 14),
                OutlinedButton.icon(
                  onPressed: () => context.go('/support'),
                  icon: const Icon(Icons.support_agent_rounded),
                  label: const Text('Human support'),
                ),
                const SizedBox(height: 18),
                _quickTools(context),
                if (moods.length >= 2) ...[
                  const SizedBox(height: 18),
                  _buildRecognisedTriggersAndPatternsCard(
                    context,
                    isDark,
                    moods,
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _conversationCard(BuildContext context) => Material(
    clipBehavior: Clip.antiAlias,
    borderRadius: BorderRadius.circular(26),
    child: Ink(
      decoration: const BoxDecoration(
        gradient: LinearGradient(
          colors: [Color(0xff781760), Color(0xffb00461)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
      ),
      child: InkWell(
        onTap: () => context.go('/e-friend'),
        child: Padding(
          padding: const EdgeInsets.all(22),
          child: Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    ValueListenableBuilder<String>(
                      valueListenable: currentCompanion,
                      builder: (context, name, _) => Text(
                        '$name · AI companion',
                        style: const TextStyle(
                          color: Color(0xffffe8f5),
                          fontWeight: FontWeight.w700,
                          fontSize: 14,
                        ),
                      ),
                    ),
                    const SizedBox(height: 10),
                    const Text(
                      'How’s your day going?',
                      style: TextStyle(
                        fontSize: 25,
                        height: 1.14,
                        letterSpacing: -.6,
                        fontWeight: FontWeight.w800,
                        color: Colors.white,
                      ),
                    ),
                    const SizedBox(height: 19),
                    const DecoratedBox(
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.all(Radius.circular(24)),
                      ),
                      child: Padding(
                        padding: EdgeInsets.symmetric(
                          horizontal: 16,
                          vertical: 11,
                        ),
                        child: Wrap(
                          crossAxisAlignment: WrapCrossAlignment.center,
                          spacing: 8,
                          children: [
                            Text(
                              'Open chat',
                              style: TextStyle(
                                fontWeight: FontWeight.w800,
                                color: Color(0xff721558),
                              ),
                            ),
                            Icon(
                              Icons.arrow_forward_rounded,
                              color: Color(0xff721558),
                              size: 18,
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              if (MediaQuery.sizeOf(context).width >= 365 &&
                  MediaQuery.textScalerOf(context).scale(16) < 21)
                const Padding(
                  padding: EdgeInsets.only(left: 10),
                  child: SerevoMark(size: 84, reverse: true),
                ),
            ],
          ),
        ),
      ),
    ),
  );
  Widget _moodCheckinCard(
    BuildContext context,
    List<MoodEntry> moods,
    bool isDark,
  ) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final now = DateTime.now();
    final start = DateTime(now.year, now.month, now.day - 6);
    final days = moods
        .map((m) => m.timestamp.toLocal())
        .where((t) => !t.isBefore(start) && !t.isAfter(now))
        .map(DateUtils.dateOnly)
        .toSet();

    return Container(
      decoration: BoxDecoration(
        color: scheme.surface,
        borderRadius: BorderRadius.circular(24),
        border: Border.all(color: scheme.outlineVariant, width: 1.1),
      ),
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  width: 44,
                  height: 44,
                  decoration: BoxDecoration(
                    color: scheme.primary.withValues(alpha: isDark ? 0.2 : 0.1),
                    borderRadius: BorderRadius.circular(14),
                  ),
                  child: Icon(
                    Icons.favorite_border_rounded,
                    color: scheme.primary,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Mood check-in',
                        style: theme.textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      const SizedBox(height: 3),
                      Text(
                        days.isEmpty
                            ? 'How are you feeling today?'
                            : 'Checked in on ${days.length} of the last 7 days.',
                        style: theme.textTheme.bodyMedium?.copyWith(
                          color: scheme.onSurfaceVariant,
                        ),
                      ),
                    ],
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
                  onPressed: () => context.push('/check-in/reflection'),
                  icon: const Icon(Icons.add_circle_outline_rounded, size: 18),
                  label: const Text('Check in'),
                ),
                OutlinedButton.icon(
                  onPressed: () => context.push('/check-in/mood'),
                  style: OutlinedButton.styleFrom(
                    foregroundColor: scheme.primary,
                    side: BorderSide(color: scheme.outlineVariant),
                  ),
                  icon: const Icon(Icons.history_rounded, size: 18),
                  label: const Text('History'),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  // ── 4. Adaptive Quick Tools Grid (calm, uncrowded, large-text safe) ───
  Widget _quickTools(BuildContext context) {
    final theme = Theme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.only(left: 2, bottom: 10),
          child: Text(
            'Everyday tools',
            style: theme.textTheme.titleMedium?.copyWith(
              fontWeight: FontWeight.w900,
            ),
          ),
        ),
        AdaptiveToolGrid(
          children: [
            PastelToolCard(
              title: 'Calm breathing',
              subtitle: 'Take a short pause',
              icon: Icons.air_rounded,
              color: SerevoColors.primaryDim,
              onTap: () => context.push('/breathing'),
            ),
            PastelToolCard(
              title: 'Daily journal',
              subtitle: 'Private on this device',
              icon: Icons.edit_note_rounded,
              color: SerevoColors.secondaryDim,
              onTap: () => context.push('/check-in/journal'),
            ),
            PastelToolCard(
              title: 'Grounding',
              subtitle: '5-4-3-2-1 reset',
              icon: Icons.landscape_rounded,
              color: SerevoColors.mint,
              onTap: () => context.push('/grounding'),
            ),
            PastelToolCard(
              title: 'Support & community',
              subtitle: 'Counsellors, circles & guides',
              icon: Icons.diversity_3_rounded,
              color: SerevoColors.blush,
              onTap: () => context.go('/support'),
            ),
          ],
        ),
      ],
    );
  }

  Widget _buildRecognisedTriggersAndPatternsCard(
    BuildContext context,
    bool isDark,
    List<MoodEntry> moods,
  ) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final textDark = scheme.onSurface;
    final analysis = TriggerPatternService.analyze(moods);

    return InkWell(
      onTap: () => context.push('/check-in/mood'),
      borderRadius: BorderRadius.circular(24),
      child: Container(
        padding: const EdgeInsets.all(20),
        decoration: BoxDecoration(
          color: scheme.surface,
          borderRadius: BorderRadius.circular(24),
          border: Border.all(color: scheme.outlineVariant, width: 1.2),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  width: 42,
                  height: 42,
                  decoration: const BoxDecoration(
                    gradient: SerevoColors.serevoFigureGradient,
                    shape: BoxShape.circle,
                  ),
                  child: const Icon(
                    Icons.radar_rounded,
                    size: 22,
                    color: Colors.white,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Recognised Triggers',
                        style: theme.textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.w900,
                          color: textDark,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        'Cyclical rhythms & patterns',
                        style: theme.textTheme.bodySmall?.copyWith(
                          fontWeight: FontWeight.w700,
                          color: scheme.primary,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 14),
            Text(
              'Identified Emotional Triggers:',
              style: theme.textTheme.labelMedium?.copyWith(
                fontWeight: FontWeight.w700,
                color: scheme.onSurfaceVariant,
              ),
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: analysis.topTriggers.take(3).map((trig) {
                return Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 6,
                  ),
                  decoration: BoxDecoration(
                    color: scheme.surfaceContainerHigh,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(
                      color: trig.difficultCount > 0
                          ? scheme.primary.withValues(alpha: 0.35)
                          : scheme.outlineVariant,
                    ),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        trig.tag,
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                          color: textDark,
                        ),
                      ),
                      if (trig.totalCount > 0) ...[
                        const SizedBox(width: 5),
                        Text(
                          '${trig.totalCount}x',
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w800,
                            color: scheme.primary,
                          ),
                        ),
                      ],
                    ],
                  ),
                );
              }).toList(),
            ),
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: scheme.surfaceContainerHigh,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: scheme.outlineVariant),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Icon(
                        Icons.insights_rounded,
                        size: 16,
                        color: scheme.secondary,
                      ),
                      const SizedBox(width: 6),
                      Expanded(
                        child: Text(
                          'Cyclical Pattern Insight',
                          style: theme.textTheme.labelLarge?.copyWith(
                            fontWeight: FontWeight.w800,
                            color: textDark,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    analysis.timeOfDayInsight,
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: scheme.onSurfaceVariant,
                      height: 1.35,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    'Serevo tip: ${analysis.topTriggers.isNotEmpty ? analysis.topTriggers.first.suggestion : analysis.timeOfDaySuggestion}',
                    style: theme.textTheme.bodySmall?.copyWith(
                      fontWeight: FontWeight.w700,
                      color: scheme.primary,
                      height: 1.35,
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              decoration: BoxDecoration(
                color: scheme.primary.withValues(alpha: isDark ? 0.18 : 0.08),
                borderRadius: BorderRadius.circular(14),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      'View full mood history & analysis',
                      style: theme.textTheme.labelLarge?.copyWith(
                        fontWeight: FontWeight.w800,
                        color: scheme.primary,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Icon(
                    Icons.arrow_forward_rounded,
                    size: 16,
                    color: scheme.primary,
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
