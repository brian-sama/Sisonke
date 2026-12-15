import 'package:serevo/shared/widgets/serevo_mark.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:serevo/core/constants/app_constants.dart';
import 'package:serevo/core/services/api_service.dart';
import 'package:serevo/core/services/security_service.dart';
import 'package:serevo/theme/serevo_colors.dart';

class SplashScreen extends StatefulWidget {
  const SplashScreen({super.key});

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen> {
  @override
  void initState() {
    super.initState();
    _navigateToHome();
  }

  Future<void> _navigateToHome() async {
    final results = await Future.wait([
      _determineDestination(),
      Future.delayed(const Duration(milliseconds: 900)),
    ]);
    if (!mounted) return;
    context.go(results[0] as String);
  }

  Future<String> _determineDestination() async {
    final prefs = await SharedPreferences.getInstance();
    final apiService = ApiService();
    final securityService = SecurityService();
    final hasCompletedOnboarding =
        prefs.getBool('onboarding_completed') ?? false;
    final isAuthenticated = await apiService.isAuthenticated;
    final pinEnabled = prefs.getBool(AppConstants.pinEnabledKey) ?? false;
    final hasPin = await securityService.hasPIN();

    if (hasCompletedOnboarding || isAuthenticated) {
      return (pinEnabled || hasPin) ? '/app-lock' : '/home';
    }
    return '/onboarding';
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    return Scaffold(
      backgroundColor: isDark
          ? theme.scaffoldBackgroundColor
          : SerevoColors.cream,
      body: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const SerevoMark(size: 106),
              const SizedBox(height: 14),
              Text(
                'Serevo',
                style: TextStyle(
                  fontSize: 32,
                  fontWeight: FontWeight.w900,
                  letterSpacing: -1.2,
                  color: isDark ? Colors.white : SerevoColors.serevoText,
                ),
              ),
              const SizedBox(height: 8),
              Text(
                'A space to talk and reflect',
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w500,
                  letterSpacing: 0.2,
                  color: isDark
                      ? Colors.white.withValues(alpha: 0.7)
                      : SerevoColors.charcoalSoft,
                ),
              ),
              const SizedBox(height: 48),
              SizedBox(
                width: 28,
                height: 28,
                child: CircularProgressIndicator(
                  strokeWidth: 2.5,
                  valueColor: AlwaysStoppedAnimation<Color>(
                    isDark ? theme.colorScheme.primary : SerevoColors.primary,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
