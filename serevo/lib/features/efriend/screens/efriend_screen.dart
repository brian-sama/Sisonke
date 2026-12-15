import 'package:serevo/shared/widgets/serevo_mark.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:serevo/core/services/api_service.dart';
import 'package:serevo/theme/serevo_colors.dart';

class EFriendScreen extends StatefulWidget {
  const EFriendScreen({super.key});

  @override
  State<EFriendScreen> createState() => _EFriendScreenState();
}

class _EFriendScreenState extends State<EFriendScreen> {
  var _persona = 'female'; // 'female' (Felicia) or 'male' (Feelix)
  final _api = ApiService();
  final _messages = <_ChatMessage>[];
  final _draftFocus = FocusNode();
  final _controller = TextEditingController();
  final _scrollController = ScrollController();
  String? _sessionId;
  var _sending = false;
  var _storageConsent = false;
  String _partial = '';
  String _mode = 'auto';
  static const modes = {
    'auto': 'Auto',
    'listen': 'Just listen',
    'think': 'Help me think',
    'distract': 'Distract me',
  };
  final _rated = <_ChatMessage>{};
  void _notice(String text) {
    if (mounted)
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text)));
  }

  Future<void> _preferences() async {
    try {
      final old = await _api.chatMemory();
      final consent = await _api.chatStorageConsent();
      if (!mounted) return;
      final result = await Navigator.of(context).push<_ChatPreferencesResult>(
        MaterialPageRoute(
          builder: (_) => _MemoryEditor(old, initialStorageConsent: consent),
        ),
      );
      if (result == null || !mounted) return;
      final consentChanged =
          result.storageConsent != consent || result.purgeServerChats;
      if (consentChanged) {
        if (!result.storageConsent)
          setState(() {
            _storageConsent = false;
            _sessionId = null;
          });
        try {
          await _api.setChatStorageConsent(
            result.storageConsent,
            purgeExisting: result.purgeServerChats,
          );
        } catch (_) {
          _notice(
            result.purgeServerChats
                ? 'Deletion unconfirmed. Reconnect and retry in chat preferences.'
                : 'Could not confirm the history setting. Please try again.',
          );
          return;
        }
        if (!mounted) return;
        setState(() => _storageConsent = result.storageConsent);
        if (result.purgeServerChats) {
          _resetChat();
          _notice(
            'Server chat history cleared. Support cases and reports are separate.',
          );
          return;
        }
      }
      await _api.saveChatMemory(result.memory);
      _notice(
        result.memory.isEmpty
            ? 'Preferences updated.'
            : 'Details saved on this device.',
      );
    } catch (_) {
      _notice('Could not update saved details. Please try again.');
    }
  }

  Future<void> _deleteChat() async {
    final id = _sessionId;
    if (id == null || _sending) return;
    final yes = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('Delete this chat?'),
        content: const Text(
          'This removes this chat and its messages from the live server and this screen. Separate support cases, reports, backups and saved preferences are not removed. This cannot be undone.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(c, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(c, true),
            child: const Text('Delete chat'),
          ),
        ],
      ),
    );
    if (yes != true || !mounted || _sending || id != _sessionId) return;
    setState(() => _sending = true);
    try {
      await _api.deleteChat(id);
      if (mounted) _resetChat();
    } catch (_) {
      _notice('Deletion could not be confirmed. Please retry.');
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  void _resetChat() {
    setState(() {
      _messages.clear();
      _rated.clear();
      _sessionId = null;
      _mode = 'auto';
      _partial = '';
      _controller.clear();
    });
  }

  Future<void> _feedback(_ChatMessage message) async {
    const options = {
      'helpful': 'Helpful',
      'robotic': 'Too robotic',
      'misunderstood': 'Missed my point',
      'advice': 'Too much advice',
      'repetitive': 'Repetitive',
      'report': 'Report this reply',
    };
    final rating = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      builder: (c) => SafeArea(
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const ListTile(
                title: Text('How was that reply?'),
                subtitle: Text(
                  'Ratings send only the category. Reports include the reply for review.',
                ),
              ),
              for (final entry in options.entries)
                ListTile(
                  title: Text(entry.value),
                  onTap: () => Navigator.pop(c, entry.key),
                ),
            ],
          ),
        ),
      ),
    );
    if (!mounted || rating == null) return;
    if (rating == 'report') {
      await _reportReply(message);
      return;
    }
    try {
      await _api.rateReply(rating);
      if (mounted) setState(() => _rated.add(message));
      _notice('Thanks for your feedback.');
    } catch (_) {
      _notice('Feedback could not be sent.');
    }
  }

  String _trustedContactName = '';

  final List<_PromptTopic> _promptTopics = const [
    _PromptTopic(
      label: 'Just chat',
      icon: Icons.forum_outlined,
      color: Color(0xFF107768),
      prompt: 'I feel like chatting. Pick a fun topic for us.',
    ),
    _PromptTopic(
      label: 'Good news',
      icon: Icons.celebration_outlined,
      color: Color(0xFF9F4E13),
      prompt: 'Something good happened today!',
    ),
    _PromptTopic(
      label: 'Just listen',
      icon: Icons.hearing_outlined,
      color: Color(0xFF7C4386),
      prompt: 'Please just listen. I want to talk about ',
    ),
    _PromptTopic(
      label: 'Overthinking',
      icon: Icons.spa_outlined,
      color: Color(0xFF1BB9B9), // Serevo Teal
      prompt:
          "I'm stuck in an overthinking loop right now. Can you help me calm my thoughts?",
    ),
    _PromptTopic(
      label: 'Feeling Low',
      icon: Icons.wb_twilight_rounded,
      color: Color(0xFFCA0174), // Serevo Magenta
      prompt:
          "I've been feeling low and exhausted today. Can we just talk for a few minutes?",
    ),
    _PromptTopic(
      label: 'Breathing Pause',
      icon: Icons.air_rounded,
      color: Color(0xFF1B75B9), // Serevo Blue
      prompt:
          "Can you guide me through a gentle 2-minute calming breathing exercise?",
    ),
    _PromptTopic(
      label: 'School & Work Stress',
      icon: Icons.school_outlined,
      color: Color(0xFFFDA737), // Serevo Amber
      prompt:
          "I'm feeling really stressed about expectations and responsibilities.",
    ),
    _PromptTopic(
      label: 'Relationships',
      icon: Icons.favorite_outline_rounded,
      color: Color(0xFFEE2B5E), // Serevo Hot Pink
      prompt: "I'm having a hard time communicating with someone I care about.",
    ),
    _PromptTopic(
      label: 'Gratitude & Hope',
      icon: Icons.light_mode_outlined,
      color: Color(0xFF6F206F), // Serevo Purple
      prompt:
          "Can you help me find one small positive thing to focus on today?",
    ),
  ];

  @override
  void initState() {
    super.initState();
    _loadPreferences();
  }

  @override
  void dispose() {
    _draftFocus.dispose();
    _controller.dispose();
    _scrollController.dispose();
    super.dispose();
  }

  void _scrollToBottom() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted && _scrollController.hasClients) {
        if (MediaQuery.disableAnimationsOf(context)) {
          _scrollController.jumpTo(_scrollController.position.maxScrollExtent);
          return;
        }
        _scrollController.animateTo(
          _scrollController.position.maxScrollExtent,
          duration: const Duration(milliseconds: 300),
          curve: Curves.easeOut,
        );
      }
    });
  }

  Future<void> _loadPreferences() async {
    final prefs = await SharedPreferences.getInstance();
    final consent = await _api.chatStorageConsent();
    if (!mounted) return;
    final savedPersona = prefs.getString('user_persona');
    setState(() {
      if (savedPersona == 'male' || savedPersona == 'female') {
        _persona = savedPersona!;
        currentCompanion.value = _persona == 'male' ? 'Feelix' : 'Felicia';
      }
      _trustedContactName = prefs.getString('trusted_contact_name') ?? '';
      _storageConsent = consent;
    });
  }

  Future<void> _setPersona(String newPersona) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('user_persona', newPersona);
    if (!mounted) return;
    currentCompanion.value = newPersona == 'male' ? 'Feelix' : 'Felicia';
    setState(() => _persona = newPersona);
  }

  BoxDecoration _backgroundDecoration(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    if (isDark) {
      return const BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [Color(0xFF140D12), Color(0xFF1A1117), Color(0xFF1F141C)],
        ),
      );
    }

    return const BoxDecoration(
      gradient: LinearGradient(
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
        colors: [SerevoColors.cream, SerevoColors.primaryDim],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
    final isChatEmpty = _messages.isEmpty;

    return Scaffold(
      backgroundColor: theme.scaffoldBackgroundColor,
      body: Container(
        decoration: _backgroundDecoration(context),
        child: SafeArea(
          bottom: false,
          child: Column(
            children: [
              // ── Top Bar ───────────────────────────────────────────
              _buildTopBar(context, isDark),

              // ── Quick Preferences & Privacy Bar ───────────────────
              _buildQuickPreferencesBar(context, isDark),

              // ── Main Content Area ─────────────────────────────────
              Expanded(
                child: isChatEmpty
                    ? _buildWelcomeHero(context, isDark)
                    : _buildMessageList(context, isDark),
              ),

              // ── Category / Suggestion Chips ───────────────────────
              if (isChatEmpty && MediaQuery.viewInsetsOf(context).bottom == 0)
                ValueListenableBuilder<TextEditingValue>(
                  valueListenable: _controller,
                  builder: (_, value, child) =>
                      value.text.isEmpty ? child! : const SizedBox.shrink(),
                  child: _buildCategoryChips(context, isDark),
                ),

              const SizedBox(height: 8),

              // ── Clearer Message Composer Dock ─────────────────────
              _buildFloatingInputDock(context, isDark),
            ],
          ),
        ),
      ),
    );
  }

  // ── Top Navigation Bar ──────────────────────────────────────────────
  Widget _buildTopBar(BuildContext context, bool isDark) {
    final scheme = Theme.of(context).colorScheme;
    final cardBg = scheme.surface;
    final iconColor = scheme.onSurface;

    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 6),
      child: Row(
        children: [
          // Circular Back Button
          _CircleButton(
            backgroundColor: cardBg,
            borderColor: scheme.outlineVariant,
            onPressed: () {
              if (Navigator.of(context).canPop()) {
                Navigator.of(context).maybePop();
              } else {
                context.go('/home');
              }
            },
            child: Icon(Icons.arrow_back_rounded, color: iconColor, size: 20),
          ),

          const SizedBox(width: 8),

          // Center Interactive Companion Pill (opens preferences directly)
          Expanded(
            child: Center(
              child: InkWell(
                onTap: () => _showOptionsSheet(context),
                borderRadius: BorderRadius.circular(24),
                child: Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 14,
                    vertical: 8,
                  ),
                  decoration: BoxDecoration(
                    color: cardBg,
                    borderRadius: BorderRadius.circular(24),
                    border: Border.all(color: scheme.outlineVariant),
                    boxShadow: [
                      BoxShadow(
                        color: Colors.black.withValues(
                          alpha: isDark ? 0.25 : 0.04,
                        ),
                        blurRadius: 10,
                        offset: const Offset(0, 2),
                      ),
                    ],
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const SerevoMark(size: 24),
                      const SizedBox(width: 8),
                      Flexible(
                        child: Text(
                          _persona == 'female' ? 'Felicia · AI' : 'Feelix · AI',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 13.5,
                            fontWeight: FontWeight.w800,
                            letterSpacing: 0.2,
                            color: iconColor,
                          ),
                        ),
                      ),
                      const SizedBox(width: 4),
                      Icon(
                        Icons.keyboard_arrow_down_rounded,
                        size: 18,
                        color: scheme.primary,
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),

          const SizedBox(width: 8),

          // Urgent Help Button (consistent with Home & Support headers)
          Tooltip(
            message: 'Urgent help',
            child: _CircleButton(
              backgroundColor: SerevoColors.danger.withValues(
                alpha: isDark ? 0.22 : 0.1,
              ),
              borderColor: SerevoColors.danger.withValues(alpha: 0.35),
              onPressed: () => context.push('/crisis-pathway'),
              child: const Icon(
                Icons.health_and_safety_rounded,
                semanticLabel: 'Urgent help',
                color: SerevoColors.danger,
                size: 20,
              ),
            ),
          ),

          const SizedBox(width: 8),

          // Options / Preferences Menu Button
          Tooltip(
            message: 'Chat preferences',
            child: _CircleButton(
              backgroundColor: cardBg,
              borderColor: scheme.outlineVariant,
              onPressed: () => _showOptionsSheet(context),
              child: Icon(
                Icons.menu_rounded,
                semanticLabel: 'Chat preferences',
                color: scheme.primary,
                size: 20,
              ),
            ),
          ),
        ],
      ),
    );
  }

  // ── Quick Access Preferences & Privacy Strip ────────────────────────
  Widget _buildQuickPreferencesBar(BuildContext context, bool isDark) {
    final scheme = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 2, 16, 6),
      child: SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        physics: const BouncingScrollPhysics(),
        child: Row(
          children: [
            ActionChip(
              avatar: Icon(Icons.tune_rounded, size: 16, color: scheme.primary),
              label: const Text('Preferences'),
              backgroundColor: scheme.surface,
              side: BorderSide(color: scheme.outlineVariant),
              onPressed: _sending ? null : () => _showOptionsSheet(context),
            ),
            const SizedBox(width: 8),
            ActionChip(
              avatar: Icon(
                _storageConsent
                    ? Icons.lock_outline_rounded
                    : Icons.visibility_off_outlined,
                size: 16,
                color: scheme.secondary,
              ),
              label: Text(
                _storageConsent ? 'Encrypted history' : 'History off',
              ),
              backgroundColor: scheme.surface,
              side: BorderSide(color: scheme.outlineVariant),
              onPressed: _sending ? null : _preferences,
            ),
            if (_mode != 'auto') ...[
              const SizedBox(width: 8),
              InputChip(
                label: Text(modes[_mode]!),
                selected: true,
                selectedColor: scheme.primary.withValues(
                  alpha: isDark ? 0.25 : 0.14,
                ),
                side: BorderSide(color: scheme.primary.withValues(alpha: 0.4)),
                onDeleted: _sending
                    ? null
                    : () => setState(() => _mode = 'auto'),
              ),
            ],
          ],
        ),
      ),
    );
  }

  // ── Welcome Hero ────────────────────────────────────────────────────
  Widget _buildWelcomeHero(BuildContext context, bool isDark) {
    final scheme = Theme.of(context).colorScheme;
    final textColor = scheme.onSurface;

    return Center(
      child: SingleChildScrollView(
        physics: const BouncingScrollPhysics(),
        padding: const EdgeInsets.symmetric(horizontal: 24),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const SizedBox(height: 10),

            const SerevoMark(size: 82),
            const SizedBox(height: 20),
            // Headline
            Text(
              'What’s on your mind?',
              textAlign: TextAlign.center,
              style: TextStyle(
                fontSize: 27,
                fontWeight: FontWeight.w800,
                letterSpacing: -0.6,
                height: 1.15,
                color: textColor,
              ),
            ),

            const SizedBox(height: 12),

            // Transparent AI & privacy subtext
            Text(
              _storageConsent
                  ? "I'm ${_persona == 'female' ? 'Felicia' : 'Feelix'}, an AI companion. I can make mistakes. Messages are saved with encryption on Serevo servers, and urgent safety concerns may be shared with a counsellor."
                  : "I'm ${_persona == 'female' ? 'Felicia' : 'Feelix'}, an AI companion. I can make mistakes. Messages go to the server to generate replies. History is off. Urgent concerns may create a separate support case.",
              textAlign: TextAlign.center,
              style: TextStyle(
                fontSize: 14,
                color: scheme.onSurfaceVariant,
                height: 1.4,
              ),
            ),

            const SizedBox(height: 20),
          ],
        ),
      ),
    );
  }

  // ── Chat Message List ───────────────────────────────────────────────
  Widget _buildMessageList(BuildContext context, bool isDark) {
    return ListView.builder(
      controller: _scrollController,
      physics: const BouncingScrollPhysics(),
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
      itemCount: _messages.length + (_sending ? 1 : 0),
      itemBuilder: (context, index) {
        if (index == _messages.length) {
          if (_partial.isNotEmpty) {
            return Padding(
              padding: const EdgeInsets.all(18),
              child: Text(_partial),
            );
          }
          return Semantics(
            liveRegion: true,
            label: 'Waiting for a reply',
            child: MediaQuery.disableAnimationsOf(context)
                ? const Padding(
                    padding: EdgeInsets.all(16),
                    child: Text('Writing a reply…'),
                  )
                : const _BotTypingRow(),
          );
        }
        final message = _messages[index];
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            _MessageBubbleRow(
              message: message,
              persona: _persona,
              isDark: isDark,
              onCounselorTap: () => context.push('/talk-to-counselor'),
              onReport: message.aiGenerated
                  ? () => _reportReply(message)
                  : null,
            ),
            if (index == _messages.length - 1 &&
                message.aiGenerated &&
                message.risk == 'LOW' &&
                !_rated.contains(message))
              TextButton.icon(
                onPressed: () => _feedback(message),
                icon: const Icon(Icons.rate_review_outlined, size: 16),
                label: const Text('Rate reply'),
              ),
          ],
        );
      },
    );
  }

  // ── Category / Suggestion Chips (scales cleanly with large text) ────
  Widget _buildCategoryChips(BuildContext context, bool isDark) {
    final scheme = Theme.of(context).colorScheme;
    final chipBg = scheme.surface;
    final chipBorder = scheme.outlineVariant;
    final textColor = scheme.onSurface;

    return SingleChildScrollView(
      padding: const EdgeInsets.symmetric(horizontal: 16),
      scrollDirection: Axis.horizontal,
      physics: const BouncingScrollPhysics(),
      child: Row(
        children: [
          for (int i = 0; i < _promptTopics.length; i++) ...[
            if (i > 0) const SizedBox(width: 8),
            InkWell(
              onTap: () => _usePrompt(_promptTopics[i].prompt),
              borderRadius: BorderRadius.circular(20),
              child: Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 14,
                  vertical: 9,
                ),
                decoration: BoxDecoration(
                  color: chipBg,
                  borderRadius: BorderRadius.circular(20),
                  border: Border.all(color: chipBorder, width: 1.1),
                  boxShadow: [
                    BoxShadow(
                      color: Colors.black.withValues(
                        alpha: isDark ? 0.18 : 0.03,
                      ),
                      blurRadius: 4,
                      offset: const Offset(0, 1),
                    ),
                  ],
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(
                      _promptTopics[i].icon,
                      size: 16,
                      color: _promptTopics[i].color,
                    ),
                    const SizedBox(width: 6),
                    Text(
                      _promptTopics[i].label,
                      style: TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w700,
                        color: textColor,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }

  // ── Clearer Message Composer Dock ───────────────────────────────────
  Widget _buildFloatingInputDock(BuildContext context, bool isDark) {
    final scheme = Theme.of(context).colorScheme;
    final dockBg = scheme.surface;

    return SafeArea(
      top: false,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 12),
        child: ListenableBuilder(
          listenable: _draftFocus,
          builder: (context, _) {
            final focused = _draftFocus.hasFocus;
            return Container(
              decoration: BoxDecoration(
                color: dockBg,
                borderRadius: BorderRadius.circular(26),
                border: Border.all(
                  color: focused ? scheme.primary : scheme.outline,
                  width: focused ? 1.8 : 1.2,
                ),
                boxShadow: [
                  BoxShadow(
                    color: (focused ? scheme.primary : Colors.black).withValues(
                      alpha: isDark ? 0.28 : (focused ? 0.1 : 0.06),
                    ),
                    blurRadius: 16,
                    offset: const Offset(0, 4),
                  ),
                ],
              ),
              padding: const EdgeInsets.fromLTRB(10, 8, 10, 8),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  // [+] Wellness & Crisis Tools
                  Tooltip(
                    message: 'Wellness tools',
                    child: InkWell(
                      onTap: () => _showPlusToolsSheet(context),
                      borderRadius: BorderRadius.circular(20),
                      child: Container(
                        width: 42,
                        height: 42,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          color: scheme.primary.withValues(
                            alpha: isDark ? 0.18 : 0.1,
                          ),
                        ),
                        child: Icon(
                          Icons.add_rounded,
                          size: 22,
                          color: scheme.primary,
                        ),
                      ),
                    ),
                  ),

                  const SizedBox(width: 10),

                  // Clear, accessible multi-line TextField
                  Expanded(
                    child: TextField(
                      controller: _controller,
                      focusNode: _draftFocus,
                      minLines: 1,
                      maxLines: 5,
                      textCapitalization: TextCapitalization.sentences,
                      style: TextStyle(
                        fontSize: 15.5,
                        fontWeight: FontWeight.w500,
                        color: scheme.onSurface,
                        height: 1.35,
                      ),
                      decoration: InputDecoration(
                        filled: false,
                        isDense: true,
                        contentPadding: const EdgeInsets.symmetric(
                          vertical: 10,
                          horizontal: 2,
                        ),
                        hintText:
                            "Write a message to ${_persona == 'female' ? 'Felicia' : 'Feelix'}…",
                        hintStyle: TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w500,
                          color: scheme.onSurfaceVariant.withValues(alpha: 0.7),
                        ),
                        border: InputBorder.none,
                        enabledBorder: InputBorder.none,
                        focusedBorder: InputBorder.none,
                      ),
                    ),
                  ),

                  const SizedBox(width: 8),

                  // Clear active / disabled Serevo Send Button
                  ValueListenableBuilder<TextEditingValue>(
                    valueListenable: _controller,
                    builder: (context, value, _) {
                      final canSend = !_sending && value.text.trim().isNotEmpty;
                      return Tooltip(
                        message: 'Send message',
                        child: InkWell(
                          onTap: canSend ? _send : null,
                          borderRadius: BorderRadius.circular(22),
                          child: AnimatedContainer(
                            duration: const Duration(milliseconds: 160),
                            width: 44,
                            height: 44,
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              gradient: canSend || _sending
                                  ? SerevoColors.serevoFigureGradient
                                  : null,
                              color: canSend || _sending
                                  ? null
                                  : scheme.surfaceContainerHigh,
                              boxShadow: canSend
                                  ? [
                                      BoxShadow(
                                        color: SerevoColors.primary.withValues(
                                          alpha: isDark ? 0.35 : 0.25,
                                        ),
                                        blurRadius: 8,
                                        offset: const Offset(0, 2),
                                      ),
                                    ]
                                  : null,
                            ),
                            child: _sending
                                ? const Center(
                                    child: SizedBox(
                                      width: 18,
                                      height: 18,
                                      child: CircularProgressIndicator(
                                        strokeWidth: 2,
                                        valueColor:
                                            AlwaysStoppedAnimation<Color>(
                                              Colors.white,
                                            ),
                                      ),
                                    ),
                                  )
                                : Center(
                                    child: Icon(
                                      Icons.arrow_upward_rounded,
                                      size: 22,
                                      color: canSend
                                          ? Colors.white
                                          : scheme.onSurfaceVariant.withValues(
                                              alpha: 0.45,
                                            ),
                                    ),
                                  ),
                          ),
                        ),
                      );
                    },
                  ),
                ],
              ),
            );
          },
        ),
      ),
    );
  }

  // ── Helper Actions ──────────────────────────────────────────────────
  void _usePrompt(String prompt) {
    if (_sending || _controller.text.isNotEmpty) return;
    _controller.value = TextEditingValue(
      text: prompt,
      selection: TextSelection.collapsed(offset: prompt.length),
    );
    _draftFocus.requestFocus();
  }

  Future<void> _reportReply(_ChatMessage message) async {
    const reasons = {
      'harmful': 'Harmful or unsafe advice',
      'inaccurate': 'Wrong or misleading information',
      'inappropriate': 'Inappropriate or sexual content',
      'offensive': 'Offensive or hateful',
      'other': 'Something else',
    };
    var selected = 'harmful';
    final detailsController = TextEditingController();
    final submit = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => StatefulBuilder(
        builder: (dialogContext, setDialogState) => AlertDialog(
          title: const Text('Report this reply'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'eFriend replies are written by AI and can be wrong. '
                  'Our team reviews every report.',
                ),
                const SizedBox(height: 8),
                RadioGroup<String>(
                  groupValue: selected,
                  onChanged: (value) =>
                      setDialogState(() => selected = value ?? selected),
                  child: Column(
                    children: [
                      for (final entry in reasons.entries)
                        RadioListTile<String>(
                          dense: true,
                          contentPadding: EdgeInsets.zero,
                          value: entry.key,
                          title: Text(entry.value),
                        ),
                    ],
                  ),
                ),
                TextField(
                  controller: detailsController,
                  maxLength: 500,
                  maxLines: 3,
                  decoration: const InputDecoration(
                    labelText: 'Anything else? (optional)',
                    border: OutlineInputBorder(),
                  ),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(dialogContext, false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(dialogContext, true),
              child: const Text('Send report'),
            ),
          ],
        ),
      ),
    );
    final details = detailsController.text;
    detailsController.dispose();
    if (submit != true || !mounted) return;

    final messenger = ScaffoldMessenger.of(context);
    try {
      await _api.reportAiResponse(
        responseText: message.text,
        reason: selected,
        sessionId: _sessionId,
        details: details,
      );
      messenger.showSnackBar(
        const SnackBar(
          content: Text('Thanks. Our team will review this reply.'),
        ),
      );
    } catch (_) {
      messenger.showSnackBar(
        const SnackBar(
          content: Text('Could not send the report. Please try again.'),
        ),
      );
    }
  }

  Future<void> _send() async {
    final text = _controller.text.trim();
    if (text.isEmpty || _sending) return;
    if (text.length > 2000) {
      if (_riskFor(text) == 'HIGH') {
        context.push('/crisis-pathway');
      } else {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text(
              'Please split your message into parts under 2,000 characters.',
            ),
          ),
        );
      }
      return;
    }
    final apiMessage = text;
    final ephemeralHistory = !_storageConsent
        ? _messages
              .map(
                (m) => {
                  'sender': m.fromUser ? 'user' : 'bot',
                  'content': m.text,
                },
              )
              .toList()
        : null;
    setState(() {
      _sending = true;
      _messages.add(_ChatMessage(fromUser: true, text: text, risk: 'CHECKING'));
      _controller.clear();
    });
    _scrollToBottom();

    try {
      final response = await _api.sendChatbotMessage(
        message: apiMessage,
        mode: _mode,
        storageConsent: _storageConsent,
        ephemeralHistory: ephemeralHistory,
        onPartial: (part) {
          if (mounted) setState(() => _partial = part);
        },
        persona: _persona,
        sessionId: _storageConsent ? _sessionId : null,
      );
      final risk = '${response['riskLevel'] ?? 'low'}'.toUpperCase();
      final reply = '${response['reply']}';
      if (!mounted) return;
      if (_storageConsent &&
          (response['storageConsent'] != true ||
              response['encryptedAtRest'] != true)) {
        setState(() {
          _storageConsent = false;
          _sessionId = null;
        });
        try {
          await _api.disableLocalHistory();
        } catch (_) {
          /* Keep sending explicit false for this screen. */
        }
        _notice(
          'Encrypted history is unavailable. Saving is off for this chat.',
        );
      }
      _sessionId = _storageConsent ? response['sessionId'] as String? : null;

      if (!mounted) return;
      setState(() {
        _messages.add(
          _ChatMessage(
            fromUser: false,
            text: reply,
            risk: risk,
            aiGenerated: true,
          ),
        );
        _partial = '';
        _sending = false;
      });
      _scrollToBottom();

      if (response['escalationRequired'] == true && mounted) {
        context.push('/crisis-pathway');
      }
    } catch (_) {
      final risk = _riskFor(text);
      if (!mounted) return;
      setState(() {
        _messages.add(
          _ChatMessage(
            fromUser: false,
            text: risk == 'HIGH'
                ? "I couldn’t confirm delivery. If you’re in immediate danger, seek emergency help now."
                : "I couldn’t confirm delivery. Check your connection. If you need help now, tap Urgent help.",
            risk: risk,
          ),
        );
        _partial = '';
        _sending = false;
      });
      _scrollToBottom();
      if (risk == 'HIGH' && mounted) {
        context.push('/crisis-pathway');
      }
    }
  }

  String _riskFor(String value) {
    final text = value.toLowerCase();
    final normalized = text.replaceAll(RegExp(r"[^a-z]+"), ' ').trim();
    if (RegExp(
          r'\b(swallowed|took|taken|taking|drank) (all|too many|too much|a bottle of|a handful of) (\w+ ){0,4}(tablets|medicine|pills|syrup|medication)\b',
        ).hasMatch(normalized) ||
        RegExp(
          r'\b(keep|started|been|am) cutting my (arms?|thighs?|wrists?|legs?)\b',
        ).hasMatch(normalized)) {
      return 'HIGH';
    }
    const highTerms = [
      'not wake up tomorrow',
      'don\'t see the reason to keep living',
      'threatened to kill me',
      'tied me up and beat me',
      'sold me to be married',
      'goodbye letters to my family',
      'die somewhere',
      'ngifuna ukufa',
      'handichadi kurarama',
      'kuzviuraya',
      'suicide',
      'kill myself',
      'end my life',
      'want to die',
      'no reason to live',
      'hurt myself',
      'harm myself',
      'going to end it',
      'nothing to live for',
      'don\'t want to wake up',
      'want to sleep forever',
      'rape',
      'sexual abuse',
      'being abused',
      'kuzviuraya',
      'ndinoda kufa',
      'ndakasuwa',
      'ndinovimba kuuraya',
      'ngifuna ukufa',
      'angisafuni ukuphila',
      'ngiyabhubha',
      'uyangishaya',
      'bangishaya',
      'bronco syrup',
      'ngoma syrup',
      'codeine syrup',
    ];
    if (highTerms.any(
      (term) => RegExp('\\b${RegExp.escape(term)}\\b').hasMatch(text),
    ))
      return 'HIGH';
    return 'LOW';
  }

  // ── Bottom Sheets ───────────────────────────────────────────────────
  void _showOptionsSheet(BuildContext context) {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (c) => SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text('Chat preferences', style: Theme.of(c).textTheme.titleLarge),
              const SizedBox(height: 12),
              SegmentedButton<String>(
                segments: const [
                  ButtonSegment(value: 'female', label: Text('Felicia')),
                  ButtonSegment(value: 'male', label: Text('Feelix')),
                ],
                selected: {_persona},
                onSelectionChanged: _sending
                    ? null
                    : (v) {
                        Navigator.pop(c);
                        _setPersona(v.first);
                      },
              ),
              const SizedBox(height: 14),
              const Text('How would you like to chat?'),
              Wrap(
                spacing: 8,
                children: [
                  for (final mode in modes.entries)
                    ChoiceChip(
                      label: Text(mode.value),
                      selected: _mode == mode.key,
                      onSelected: _sending
                          ? null
                          : (_) {
                              Navigator.pop(c);
                              setState(() => _mode = mode.key);
                            },
                    ),
                ],
              ),
              ListTile(
                leading: const Icon(Icons.tune),
                title: const Text('Details I choose to share'),
                subtitle: const Text('Optional · Edit or forget anytime'),
                onTap: () {
                  Navigator.pop(c);
                  _preferences();
                },
              ),
              if (_trustedContactName.isNotEmpty)
                ListTile(
                  leading: const Icon(Icons.volunteer_activism_outlined),
                  title: Text('Draft SMS to $_trustedContactName'),
                  onTap: () {
                    Navigator.pop(c);
                    _showCheckOnMeSheet(context);
                  },
                ),
              ListTile(
                leading: const Icon(Icons.support_agent),
                title: const Text('Request a human counsellor'),
                onTap: () {
                  Navigator.pop(c);
                  context.push('/talk-to-counselor');
                },
              ),
              if (_messages.isNotEmpty) ...[
                const Divider(),
                ListTile(
                  enabled: !_sending,
                  leading: const Icon(Icons.add_comment_outlined),
                  title: const Text('Start new chat'),
                  subtitle: const Text(
                    'Clears this screen only. The server copy remains and cannot be reopened here.',
                  ),
                  onTap: () {
                    Navigator.pop(c);
                    _resetChat();
                  },
                ),
                if (_sessionId != null)
                  ListTile(
                    enabled: !_sending,
                    leading: const Icon(Icons.delete_outline),
                    title: const Text('Delete chat from server'),
                    onTap: () {
                      Navigator.pop(c);
                      _deleteChat();
                    },
                  ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  void _showPlusToolsSheet(BuildContext context) {
    showModalBottomSheet<void>(
      context: context,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
      ),
      builder: (sheetContext) {
        return SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 16, 20, 24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Center(
                  child: Container(
                    width: 40,
                    height: 4,
                    decoration: BoxDecoration(
                      color: Colors.black12,
                      borderRadius: BorderRadius.circular(2),
                    ),
                  ),
                ),
                const SizedBox(height: 16),
                const Text(
                  'Support & Wellness Tools',
                  style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
                ),
                const SizedBox(height: 14),
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: const CircleAvatar(
                    backgroundColor: Color(0xFFDCFCE7),
                    child: Icon(
                      Icons.self_improvement_rounded,
                      color: Color(0xFF16A34A),
                    ),
                  ),
                  title: const Text('Calm Breathing Pause'),
                  subtitle: const Text(
                    'Take 60 seconds to regulate your heart rate',
                  ),
                  onTap: () {
                    Navigator.pop(sheetContext);
                    context.push('/breathing');
                  },
                ),
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: const CircleAvatar(
                    backgroundColor: Color(0xFFEDE9FE),
                    child: Icon(
                      Icons.edit_note_rounded,
                      color: Color(0xFF7C3AED),
                    ),
                  ),
                  title: const Text('Journal My Feelings'),
                  subtitle: const Text(
                    'Write privately and reflect on your mood',
                  ),
                  onTap: () {
                    Navigator.pop(sheetContext);
                    context.push('/check-in/journal');
                  },
                ),
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: const CircleAvatar(
                    backgroundColor: Color(0xFFFEE2E2),
                    child: Icon(
                      Icons.shield_outlined,
                      color: Color(0xFFDC2626),
                    ),
                  ),
                  title: const Text('Crisis Pathway & Helplines'),
                  subtitle: const Text(
                    'Emergency support lines and immediate human safety',
                  ),
                  onTap: () {
                    Navigator.pop(sheetContext);
                    context.push('/crisis-pathway');
                  },
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  void _showCheckOnMeSheet(BuildContext context) {
    showModalBottomSheet<void>(
      context: context,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
      ),
      builder: (sheetContext) {
        return Padding(
          padding: const EdgeInsets.fromLTRB(24, 20, 24, 32),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Expanded(
                    child: Text(
                      'Send a check-in to $_trustedContactName',
                      style: const TextStyle(
                        fontSize: 17,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  ),
                  IconButton(
                    icon: const Icon(Icons.close_rounded),
                    onPressed: () => Navigator.pop(sheetContext),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              const Text(
                'Review the SMS in your messaging app. You choose whether to send it. Standard SMS rates may apply.',
                style: TextStyle(fontSize: 14, color: Color(0xFF6B7280)),
              ),
              const SizedBox(height: 24),
              SizedBox(
                width: double.infinity,
                child: ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: SerevoColors.primary,
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(vertical: 14),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(28),
                    ),
                    elevation: 0,
                  ),
                  onPressed: () async {
                    final messenger = ScaffoldMessenger.of(context);
                    Navigator.pop(sheetContext);
                    try {
                      final prefs = await SharedPreferences.getInstance();
                      final number =
                          (prefs.getString('trusted_contact_phone') ?? '')
                              .replaceAll(RegExp(r'[ ()-]'), '');
                      if (!RegExp(r'^\+?[0-9]{5,15}$').hasMatch(number))
                        throw const FormatException();
                      final uri = Uri(
                        scheme: 'sms',
                        path: number,
                        query:
                            'body=${Uri.encodeComponent("Could you check in with me when you have a moment?")}',
                      );
                      if (!await launchUrl(
                        uri,
                        mode: LaunchMode.externalApplication,
                      ))
                        throw const FormatException();
                    } catch (_) {
                      messenger.showSnackBar(
                        const SnackBar(
                          content: Text(
                            'Could not open SMS. Check the saved phone number or contact them directly.',
                          ),
                        ),
                      );
                    }
                  },
                  child: const Text(
                    'Open SMS draft',
                    style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
                  ),
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}

// ── Models & Visual Components ─────────────────────────────────────────

class _PromptTopic {
  final String label;
  final IconData icon;
  final Color color;
  final String prompt;

  const _PromptTopic({
    required this.label,
    required this.icon,
    required this.color,
    required this.prompt,
  });
}

class _ChatMessage {
  final bool fromUser;
  final String text;
  final String risk;
  final bool aiGenerated;

  const _ChatMessage({
    required this.fromUser,
    required this.text,
    required this.risk,
    this.aiGenerated = false,
  });
}

class _CircleButton extends StatelessWidget {
  final Color backgroundColor;
  final Color? borderColor;
  final Widget child;
  final VoidCallback onPressed;

  const _CircleButton({
    required this.backgroundColor,
    this.borderColor,
    required this.child,
    required this.onPressed,
  });

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return InkWell(
      onTap: onPressed,
      borderRadius: BorderRadius.circular(22),
      child: Container(
        width: 42,
        height: 42,
        decoration: BoxDecoration(
          color: backgroundColor,
          shape: BoxShape.circle,
          border: borderColor != null
              ? Border.all(color: borderColor!, width: 1.1)
              : null,
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(alpha: isDark ? 0.25 : 0.04),
              blurRadius: 10,
              offset: const Offset(0, 2),
            ),
          ],
        ),
        child: Center(child: child),
      ),
    );
  }
}

// ── Companion Mascot ──────────────────────────────────────────────────
class _MessageBubbleRow extends StatelessWidget {
  final _ChatMessage message;
  final String persona;
  final bool isDark;
  final VoidCallback onCounselorTap;
  final VoidCallback? onReport;

  const _MessageBubbleRow({
    required this.message,
    required this.persona,
    required this.isDark,
    required this.onCounselorTap,
    this.onReport,
  });

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final isUser = message.fromUser;
    final isHighRisk = message.risk == 'HIGH';

    if (isUser) {
      return Align(
        alignment: Alignment.centerRight,
        child: Container(
          margin: const EdgeInsets.symmetric(vertical: 4),
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          constraints: BoxConstraints(
            maxWidth: MediaQuery.of(context).size.width * 0.78,
          ),
          decoration: BoxDecoration(
            gradient: SerevoColors.serevoFigureGradient,
            borderRadius: const BorderRadius.only(
              topLeft: Radius.circular(20),
              topRight: Radius.circular(20),
              bottomLeft: Radius.circular(20),
              bottomRight: Radius.circular(6),
            ),
            boxShadow: [
              BoxShadow(
                color: SerevoColors.primary.withValues(alpha: 0.18),
                blurRadius: 8,
                offset: const Offset(0, 2),
              ),
            ],
          ),
          child: SelectableText(
            message.text,
            style: const TextStyle(
              fontSize: 16,
              fontWeight: FontWeight.w500,
              color: Colors.white,
              height: 1.35,
            ),
          ),
        ),
      );
    }

    // Bot Response with unified Serevo avatar & card surface
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: 32,
            height: 32,
            margin: const EdgeInsets.only(top: 2, right: 10),
            decoration: const BoxDecoration(
              shape: BoxShape.circle,
              gradient: SerevoColors.serevoFigureGradient,
            ),
            child: const Center(child: SerevoMark(size: 23, reverse: true)),
          ),

          // Message Card
          Expanded(
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
              decoration: BoxDecoration(
                color: isHighRisk
                    ? (isDark
                          ? const Color(0xFF381F26)
                          : const Color(0xFFFFF1F2))
                    : scheme.surface,
                borderRadius: const BorderRadius.only(
                  topLeft: Radius.circular(6),
                  topRight: Radius.circular(20),
                  bottomLeft: Radius.circular(20),
                  bottomRight: Radius.circular(20),
                ),
                border: Border.all(
                  color: isHighRisk
                      ? SerevoColors.danger.withValues(alpha: 0.5)
                      : scheme.outlineVariant,
                  width: 1.1,
                ),
                boxShadow: [
                  BoxShadow(
                    color: Colors.black.withValues(alpha: isDark ? 0.2 : 0.04),
                    blurRadius: 8,
                    offset: const Offset(0, 2),
                  ),
                ],
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  SelectableText(
                    message.text,
                    style: TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w500,
                      color: scheme.onSurface,
                      height: 1.4,
                    ),
                  ),
                  if (isHighRisk) ...[
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        const Icon(
                          Icons.health_and_safety_rounded,
                          size: 16,
                          color: Color(0xFFF43F5E),
                        ),
                        const SizedBox(width: 6),
                        const Expanded(
                          child: Text(
                            'Please let us connect you with immediate human support.',
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w600,
                              color: Color(0xFFF43F5E),
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    OutlinedButton.icon(
                      style: OutlinedButton.styleFrom(
                        foregroundColor: const Color(0xFFF43F5E),
                        side: const BorderSide(color: Color(0xFFF43F5E)),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(16),
                        ),
                        padding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 8,
                        ),
                      ),
                      onPressed: onCounselorTap,
                      icon: const Icon(Icons.support_agent_rounded, size: 16),
                      label: const Text('Speak to a Counselor now'),
                    ),
                  ],
                  if (onReport != null)
                    Align(
                      alignment: Alignment.centerRight,
                      child: TextButton.icon(
                        style: TextButton.styleFrom(
                          padding: const EdgeInsets.symmetric(horizontal: 6),
                          minimumSize: const Size(0, 30),
                          tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                          foregroundColor: isDark
                              ? Colors.white60
                              : const Color(0xFF64748B),
                        ),
                        onPressed: onReport,
                        icon: const Icon(Icons.flag_outlined, size: 15),
                        label: const Text(
                          'Report',
                          style: TextStyle(fontSize: 12),
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

// ── Bot Typing Indicator ──────────────────────────────────────────────
class _BotTypingRow extends StatefulWidget {
  const _BotTypingRow();

  @override
  State<_BotTypingRow> createState() => _BotTypingRowState();
}

class _BotTypingRowState extends State<_BotTypingRow>
    with SingleTickerProviderStateMixin {
  late AnimationController _animController;

  @override
  void initState() {
    super.initState();
    _animController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1000),
    )..repeat(reverse: true);
  }

  @override
  void dispose() {
    _animController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        children: [
          Container(
            width: 32,
            height: 32,
            margin: const EdgeInsets.only(right: 10),
            decoration: const BoxDecoration(
              shape: BoxShape.circle,
              gradient: SerevoColors.serevoFigureGradient,
            ),
            child: const Center(child: SerevoMark(size: 23, reverse: true)),
          ),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            decoration: BoxDecoration(
              color: scheme.surface,
              borderRadius: BorderRadius.circular(18),
              border: Border.all(color: scheme.outlineVariant),
            ),
            child: AnimatedBuilder(
              animation: _animController,
              builder: (context, child) {
                return Row(
                  mainAxisSize: MainAxisSize.min,
                  children: List.generate(3, (index) {
                    final delay = index * 0.25;
                    final raw = (_animController.value - delay).clamp(0.0, 1.0);
                    final scale = 0.5 + (raw * 0.5);
                    return Container(
                      margin: const EdgeInsets.symmetric(horizontal: 3),
                      width: 7 * scale,
                      height: 7 * scale,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: scheme.primary,
                      ),
                    );
                  }),
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}

class _ChatPreferencesResult {
  final Map<String, String> memory;
  final bool storageConsent;
  final bool purgeServerChats;
  const _ChatPreferencesResult({
    required this.memory,
    required this.storageConsent,
    this.purgeServerChats = false,
  });
}

class _MemoryEditor extends StatefulWidget {
  final Map<String, String> initial;
  final bool initialStorageConsent;
  const _MemoryEditor(this.initial, {this.initialStorageConsent = false});
  @override
  State<_MemoryEditor> createState() => _MemoryEditorState();
}

class _MemoryEditorState extends State<_MemoryEditor> {
  late final values = Map<String, String>.of(widget.initial);
  late bool enabled = widget.initial.isNotEmpty;
  late bool storageConsent = widget.initialStorageConsent;
  static const labels = {
    'nickname': 'Preferred name',
    'interests': 'Interests',
    'goal': 'A goal',
    'event': 'An upcoming event',
  };
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('My chat details & privacy')),
    body: SafeArea(
      child: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          const Text(
            'Choose whether Serevo saves encrypted chat history on the server. When off, the server still receives recent messages to reply. Switching tabs keeps this conversation open. Support cases and reports may be saved separately.',
          ),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Save encrypted chat history on server'),
            subtitle: Text(
              storageConsent
                  ? 'On — encrypted at rest on Serevo servers'
                  : 'Off — no saved chat history',
            ),
            value: storageConsent,
            onChanged: (v) => setState(() => storageConsent = v),
          ),
          const Divider(height: 24),
          const Text(
            'Only add details you want Serevo to use. They are saved in secure storage on this device and sent to the Serevo server with each new message. Replies can mention them. Avoid sensitive information. Removing details does not erase previous chats.',
          ),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Use my details in chats'),
            value: enabled,
            onChanged: (v) => setState(() => enabled = v),
          ),
          if (enabled) ...[
            for (final e in labels.entries)
              TextFormField(
                initialValue: values[e.key],
                onChanged: (v) => values[e.key] = v.trim(),
                maxLength: e.key == 'nickname'
                    ? 32
                    : e.key == 'event'
                    ? 80
                    : 100,
                decoration: InputDecoration(labelText: e.value),
              ),
            DropdownButtonFormField<String>(
              initialValue: values['preference'] ?? 'auto',
              decoration: const InputDecoration(labelText: 'Reply style'),
              items: [
                for (final s in ['auto', 'short', 'warm', 'direct'])
                  DropdownMenuItem(value: s, child: Text(s)),
              ],
              onChanged: (v) => values['preference'] = v ?? 'auto',
            ),
          ],
          const SizedBox(height: 12),
          FilledButton(
            onPressed: () {
              values.removeWhere(
                (k, v) => v.isEmpty || k == 'preference' && v == 'auto',
              );
              Navigator.pop(
                context,
                _ChatPreferencesResult(
                  memory: enabled ? values : <String, String>{},
                  storageConsent: storageConsent,
                ),
              );
            },
            child: Text(enabled ? 'Save preferences' : 'Save privacy settings'),
          ),
          TextButton(
            onPressed: () async {
              final ok = await showDialog<bool>(
                context: context,
                builder: (c) => AlertDialog(
                  title: const Text('Delete all saved chats?'),
                  content: const Text(
                    'This turns off saving and clears your server chat history and current chat. It cannot be undone. Reports, support cases and saved preferences are separate.',
                  ),
                  actions: [
                    TextButton(
                      onPressed: () => Navigator.pop(c, false),
                      child: const Text('Cancel'),
                    ),
                    FilledButton(
                      onPressed: () => Navigator.pop(c, true),
                      child: const Text('Delete all chats'),
                    ),
                  ],
                ),
              );
              if (ok == true && context.mounted)
                Navigator.pop(
                  context,
                  _ChatPreferencesResult(
                    memory: widget.initial,
                    storageConsent: false,
                    purgeServerChats: true,
                  ),
                );
            },
            child: const Text('Turn off saving & delete server chats'),
          ),
          if (widget.initial.isNotEmpty)
            TextButton(
              onPressed: () => Navigator.pop(
                context,
                _ChatPreferencesResult(
                  memory: <String, String>{},
                  storageConsent: storageConsent,
                ),
              ),
              child: const Text('Forget all saved details'),
            ),
        ],
      ),
    ),
  );
}
