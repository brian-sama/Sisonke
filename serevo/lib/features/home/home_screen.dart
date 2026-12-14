import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:serevo/features/checkin/providers/mood_provider.dart';
import 'package:serevo/features/checkin/services/trigger_pattern_service.dart';
import 'package:serevo/shared/models/mood.dart';
import 'package:serevo/shared/widgets/emergency_help_button.dart';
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
      _nickname = prefs.getString('user_nickname') ?? '';
    });
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
    final primaryTextColor = isDark
        ? theme.colorScheme.onSurface
        : SerevoColors.charcoal;
    final displayName = _nickname.isNotEmpty ? _nickname : 'Friend';
    final moods = ref.watch(moodEntriesProvider);

    return Scaffold(
      backgroundColor: isDark
          ? const Color(0xFF14110E)
          : const Color(0xFFFAF7F2),
      body: SafeArea(
        child: SingleChildScrollView(
          physics: const BouncingScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(20, 14, 20, 100),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // ── Header (Hello, Name + Avatar + Bell + Calendar) ────
              _buildTopHeader(context, displayName, isDark, primaryTextColor),

              const SizedBox(height: 22),

              _conversationCard(context),
              const SizedBox(height: 16),
              _week(context, moods),
              const SizedBox(height: 16),
              _tools(context),
              if (moods.isNotEmpty) ...[
                const SizedBox(height: 18),
                _buildRecognisedTriggersAndPatternsCard(context, isDark, moods),
              ],
            ],
          ),
        ),
      ),
      floatingActionButton: EmergencyHelpButton(
        onPressed: () => context.push('/emergency'),
      ),
    );
  }

  // ── 1. Top Header ───────────────────────────────────────────────────
  Widget _buildTopHeader(
    BuildContext context,
    String displayName,
    bool isDark,
    Color primaryTextColor,
  ) {
    final buttonBg = isDark ? const Color(0xFF241E1A) : Colors.white;
    final buttonBorder = isDark
        ? const Color(0xFF382E28)
        : const Color(0xFFF0E7DE);

    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        // Left: Avatar + "Hello, Name" (tap to open Profile & Safety)
        Expanded(
          child: InkWell(
            onTap: () => context.push('/profile-safety'),
            borderRadius: BorderRadius.circular(24),
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 4, horizontal: 2),
              child: Row(
                children: [
                  Container(
                    width: 46,
                    height: 46,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: Colors.white,
                      boxShadow: [
                        BoxShadow(
                          color: const Color(
                            0xFFCA0174,
                          ).withValues(alpha: 0.18),
                          blurRadius: 10,
                          offset: const Offset(0, 3),
                        ),
                      ],
                    ),
                    child: ClipOval(
                      child: Image.asset(
                        'assets/logo.png',
                        fit: BoxFit.contain,
                        errorBuilder: (context, error, stackTrace) =>
                            const Center(
                              child: Text('🌸', style: TextStyle(fontSize: 22)),
                            ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Hello,',
                          style: TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                            color: primaryTextColor.withValues(alpha: 0.6),
                          ),
                        ),
                        Text(
                          displayName,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 22,
                            fontWeight: FontWeight.w900,
                            letterSpacing: -0.3,
                            color: primaryTextColor,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),

        // Right: Notification Bell, Calendar & Settings Buttons
        Row(
          children: [
            _buildRoundHeaderButton(
              icon: Icons.notifications_none_rounded,
              bg: buttonBg,
              border: buttonBorder,
              onTap: () => context.push('/notifications'),
              badge: false,
            ),
            const SizedBox(width: 8),
            _buildRoundHeaderButton(
              icon: Icons.settings_outlined,
              bg: buttonBg,
              border: buttonBorder,
              onTap: () => context.push('/settings'),
            ),
          ],
        ),
      ],
    );
  }

  Widget _buildRoundHeaderButton({
    required IconData icon,
    required Color bg,
    required Color border,
    required VoidCallback onTap,
    bool badge = false,
  }) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(22),
      child: Container(
        width: 42,
        height: 42,
        decoration: BoxDecoration(
          color: bg,
          shape: BoxShape.circle,
          border: Border.all(color: border, width: 1.1),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(alpha: 0.03),
              blurRadius: 6,
              offset: const Offset(0, 2),
            ),
          ],
        ),
        child: Stack(
          alignment: Alignment.center,
          children: [
            Icon(icon, size: 20, color: const Color(0xFFFF7A3D)),
            if (badge)
              Positioned(
                top: 10,
                right: 10,
                child: Container(
                  width: 7,
                  height: 7,
                  decoration: const BoxDecoration(
                    color: Color(0xFFF43F5E),
                    shape: BoxShape.circle,
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }

  // ── 2. Hero Carousel Cards ──────────────────────────────────────────
  Widget _conversationCard(BuildContext context) {
    return Material(
      color: const Color(0xFF075C60),
      borderRadius: BorderRadius.circular(26),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: () => context.go('/e-friend'),
        child: Padding(
          padding: const EdgeInsets.all(22),
          child: Row(
            children: [
              const Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'SEREVO AI',
                      style: TextStyle(
                        color: Color(0xFFA3F5E9),
                        letterSpacing: 1.6,
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    SizedBox(height: 12),
                    Text(
                      'What’s on your mind?',
                      style: TextStyle(
                        color: Colors.white,
                        fontSize: 25,
                        height: 1.14,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    SizedBox(height: 20),
                    Wrap(
                      crossAxisAlignment: WrapCrossAlignment.center,
                      spacing: 8,
                      children: [
                        Text(
                          'Start a chat',
                          style: TextStyle(
                            color: Colors.white,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        Icon(
                          Icons.arrow_forward_rounded,
                          color: Colors.white,
                          size: 18,
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              if (MediaQuery.sizeOf(context).width >= 360)
                const ExcludeSemantics(child: _SmilingCloudMascot(size: 88)),
            ],
          ),
        ),
      ),
    );
  }

  Widget _week(BuildContext context, List<MoodEntry> moods) {
    final now = DateTime.now();
    final start = DateTime(now.year, now.month, now.day - 6);
    final days = moods
        .map((m) => m.timestamp.toLocal())
        .where((t) => !t.isBefore(start) && !t.isAfter(now))
        .map(DateUtils.dateOnly)
        .toSet();
    return Card(
      margin: EdgeInsets.zero,
      elevation: 0,
      child: ListTile(
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
        leading: const Icon(
          Icons.favorite_border_rounded,
          color: Color(0xFFCA0174),
        ),
        title: const Text(
          'Mood check-in',
          style: TextStyle(fontWeight: FontWeight.w700),
        ),
        subtitle: Text(
          days.isEmpty
              ? 'How are you feeling today?'
              : 'Checked in on ${days.length} of the last 7 days',
        ),
        trailing: const Icon(Icons.add_circle_outline_rounded),
        onTap: () => context.go('/check-in/mood'),
      ),
    );
  }

  Widget _tools(BuildContext context) {
    Widget link(String label, IconData icon, String route) => ListTile(
      leading: Icon(icon),
      title: Text(label),
      trailing: const Icon(Icons.chevron_right_rounded),
      onTap: () => context.push(route),
    );
    return Card(
      margin: EdgeInsets.zero,
      elevation: 0,
      child: Column(
        children: [
          link('Calm breathing', Icons.air_rounded, '/breathing'),
          link('Daily journal', Icons.edit_note_rounded, '/check-in/journal'),
          link('Urgent help', Icons.support_agent_rounded, '/emergency'),
          ExpansionTile(
            key: const PageStorageKey<String>('serevo-community'),
            leading: const Icon(Icons.people_outline_rounded),
            title: const Text('Community and resources'),
            children: [
              link('Ubuntu Circles', Icons.forum_outlined, '/circles'),
              link(
                'More Than Words',
                Icons.collections_outlined,
                '/more-than-words',
              ),
              link('Resources', Icons.menu_book_outlined, '/resources'),
              link('Saved items', Icons.bookmark_border_rounded, '/bookmarks'),
              link(
                'Questions and answers',
                Icons.question_answer_outlined,
                '/qa',
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildRecognisedTriggersAndPatternsCard(
    BuildContext context,
    bool isDark,
    List<MoodEntry> moods,
  ) {
    final cardBg = isDark ? const Color(0xFF241E1A) : Colors.white;
    final cardBorder = isDark
        ? const Color(0xFF382E28)
        : const Color(0xFFF0E7DE);
    final textDark = isDark ? Colors.white : SerevoColors.charcoal;
    final analysis = TriggerPatternService.analyze(moods);

    return InkWell(
      onTap: () => context.push('/check-in/mood'),
      borderRadius: BorderRadius.circular(28),
      child: Container(
        padding: const EdgeInsets.all(20),
        decoration: BoxDecoration(
          color: cardBg,
          borderRadius: BorderRadius.circular(28),
          border: Border.all(color: cardBorder, width: 1.2),
          boxShadow: [
            BoxShadow(
              color: const Color(
                0xFFFDA737,
              ).withValues(alpha: isDark ? 0.2 : 0.06),
              blurRadius: 16,
              offset: const Offset(0, 5),
            ),
          ],
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Top Badge Row
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Row(
                  children: [
                    Container(
                      width: 42,
                      height: 42,
                      decoration: BoxDecoration(
                        gradient: const LinearGradient(
                          begin: Alignment.topLeft,
                          end: Alignment.bottomRight,
                          colors: [Color(0xFFFDA737), Color(0xFFF7584B)],
                        ),
                        shape: BoxShape.circle,
                        boxShadow: [
                          BoxShadow(
                            color: const Color(
                              0xFFFDA737,
                            ).withValues(alpha: 0.3),
                            blurRadius: 8,
                            offset: const Offset(0, 3),
                          ),
                        ],
                      ),
                      child: const Icon(
                        Icons.radar_rounded,
                        size: 22,
                        color: Colors.white,
                      ),
                    ),
                    const SizedBox(width: 12),
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Recognised Triggers',
                          style: TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.w900,
                            letterSpacing: -0.3,
                            color: textDark,
                          ),
                        ),
                        const SizedBox(height: 2),
                        const Text(
                          'Cyclical Rhythms & Patterns',
                          style: TextStyle(
                            fontSize: 11.5,
                            fontWeight: FontWeight.w600,
                            color: Color(0xFFF76844),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 5,
                  ),
                  decoration: BoxDecoration(
                    color: const Color(0xFFFDA737).withValues(alpha: 0.15),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: const Text(
                    'SEREVO AI',
                    style: TextStyle(
                      fontSize: 10,
                      fontWeight: FontWeight.w900,
                      letterSpacing: 0.5,
                      color: Color(0xFFD3155F),
                    ),
                  ),
                ),
              ],
            ),

            const SizedBox(height: 14),

            // Top Detected Triggers Chips
            Text(
              'Identified Emotional Triggers:',
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w700,
                color: textDark.withValues(alpha: 0.6),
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
                    vertical: 5,
                  ),
                  decoration: BoxDecoration(
                    color: isDark
                        ? const Color(0xFF2E221A)
                        : const Color(0xFFFAF7F2),
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(
                      color: trig.difficultCount > 0
                          ? const Color(0xFFCA0174).withValues(alpha: 0.3)
                          : (isDark ? const Color(0xFF45352A) : Colors.black12),
                    ),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        trig.tag,
                        style: TextStyle(
                          fontSize: 11.5,
                          fontWeight: FontWeight.w700,
                          color: isDark
                              ? const Color(0xFFF5E7DF)
                              : const Color(0xFF2F3433),
                        ),
                      ),
                      if (trig.totalCount > 0) ...[
                        const SizedBox(width: 5),
                        Text(
                          '${trig.totalCount}x',
                          style: const TextStyle(
                            fontSize: 10,
                            fontWeight: FontWeight.w800,
                            color: Color(0xFFCA0174),
                          ),
                        ),
                      ],
                    ],
                  ),
                );
              }).toList(),
            ),

            const SizedBox(height: 12),

            // Pattern Rhythms (Time & Day)
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: isDark
                    ? const Color(0xFF2A2019)
                    : const Color(0xFFFAF7F2),
                borderRadius: BorderRadius.circular(16),
                border: Border.all(
                  color: isDark
                      ? const Color(0xFF3D2F25)
                      : Colors.black.withValues(alpha: 0.05),
                ),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      const Icon(
                        Icons.insights_rounded,
                        size: 14,
                        color: Color(0xFF1B75B9),
                      ),
                      const SizedBox(width: 6),
                      Text(
                        'Cyclical Pattern Insight',
                        style: TextStyle(
                          fontSize: 11.5,
                          fontWeight: FontWeight.w800,
                          color: textDark,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    analysis.timeOfDayInsight,
                    style: TextStyle(
                      fontSize: 12,
                      color: textDark.withValues(alpha: 0.75),
                      height: 1.3,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    '💡 Serevo recommendation: ${analysis.topTriggers.isNotEmpty ? analysis.topTriggers.first.suggestion : analysis.timeOfDaySuggestion}',
                    style: const TextStyle(
                      fontSize: 11.5,
                      fontWeight: FontWeight.w600,
                      color: Color(0xFF921966),
                      height: 1.3,
                    ),
                  ),
                ],
              ),
            ),

            const SizedBox(height: 14),

            Container(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              decoration: BoxDecoration(
                color: const Color(0xFFFDA737).withValues(alpha: 0.1),
                borderRadius: BorderRadius.circular(16),
              ),
              child: const Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    'View Full Emotional History & Analysis',
                    style: TextStyle(
                      fontSize: 12.5,
                      fontWeight: FontWeight.w800,
                      color: Color(0xFF921966),
                    ),
                  ),
                  Icon(
                    Icons.arrow_forward_rounded,
                    size: 16,
                    color: Color(0xFF921966),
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

// ── Models & Custom Mascot Painters ───────────────────────────────────

class _SmilingCloudMascot extends StatelessWidget {
  final double size;
  const _SmilingCloudMascot({this.size = 100});

  @override
  Widget build(BuildContext context) {
    return CustomPaint(size: Size(size, size), painter: _SmilingCloudPainter());
  }
}

class _SmilingCloudPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final scale = size.width / 100.0;

    final bodyPaint = Paint()
      ..color = Colors.white.withValues(alpha: 0.92)
      ..style = PaintingStyle.fill;

    // Draw fluffy cloud
    canvas.drawCircle(Offset(32 * scale, 55 * scale), 20 * scale, bodyPaint);
    canvas.drawCircle(Offset(52 * scale, 42 * scale), 24 * scale, bodyPaint);
    canvas.drawCircle(Offset(70 * scale, 56 * scale), 18 * scale, bodyPaint);
    canvas.drawRRect(
      RRect.fromRectAndRadius(
        Rect.fromLTWH(26 * scale, 52 * scale, 50 * scale, 22 * scale),
        Radius.circular(12 * scale),
      ),
      bodyPaint,
    );

    // Eyes (curved happy eyes)
    final eyeStroke = Paint()
      ..color = const Color(0xFF4C1D95)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.2 * scale
      ..strokeCap = StrokeCap.round;

    final leftEye = Path()
      ..moveTo(42 * scale, 50 * scale)
      ..quadraticBezierTo(46 * scale, 46 * scale, 50 * scale, 50 * scale);
    final rightEye = Path()
      ..moveTo(56 * scale, 50 * scale)
      ..quadraticBezierTo(60 * scale, 46 * scale, 64 * scale, 50 * scale);
    canvas.drawPath(leftEye, eyeStroke);
    canvas.drawPath(rightEye, eyeStroke);

    // Smile
    final mouth = Path()
      ..moveTo(51 * scale, 56 * scale)
      ..quadraticBezierTo(54 * scale, 60 * scale, 57 * scale, 56 * scale);
    canvas.drawPath(mouth, eyeStroke);

    // Blush
    final blush = Paint()
      ..color = const Color(0xFFF472B6).withValues(alpha: 0.5)
      ..style = PaintingStyle.fill;
    canvas.drawCircle(Offset(38 * scale, 53 * scale), 4 * scale, blush);
    canvas.drawCircle(Offset(68 * scale, 53 * scale), 4 * scale, blush);
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
