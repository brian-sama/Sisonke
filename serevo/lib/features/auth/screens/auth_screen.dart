import 'package:serevo/shared/widgets/serevo_mark.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:serevo/core/exceptions/api_exception.dart';
import 'package:serevo/core/services/api_service.dart';
import 'package:serevo/shared/widgets/index.dart';
import 'package:serevo/theme/serevo_colors.dart';

class AuthScreen extends StatefulWidget {
  const AuthScreen({super.key});

  @override
  State<AuthScreen> createState() => _AuthScreenState();
}

class _AuthScreenState extends State<AuthScreen> {
  final _api = ApiService();
  final _email = TextEditingController();
  final _password = TextEditingController();
  var _registering = false;
  var _loading = false;
  var _obscurePassword = true;
  String? _error;

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return SerevoScaffold(
      title: _registering ? 'Create personal account' : 'Sign in',
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          const Center(child: SerevoMark(size: 72, label: 'Serevo')),
          const SizedBox(height: 12),
          WellnessIllustrationCard(
            title: _registering
                ? 'Your personal Serevo account'
                : 'Welcome to Serevo',
            body:
                'Use Serevo independently. Joining an organisation programme is optional.',
            icon: Icons.lock_open_rounded,
            color: SerevoColors.mint,
          ),
          const SizedBox(height: 20),
          TextField(
            controller: _email,
            keyboardType: TextInputType.emailAddress,
            decoration: const InputDecoration(
              labelText: 'Email',
              prefixIcon: Icon(Icons.mail_outline_rounded),
            ),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _password,
            obscureText: _obscurePassword,
            decoration: InputDecoration(
              labelText: 'Password',
              prefixIcon: const Icon(Icons.lock_outline_rounded),
              suffixIcon: IconButton(
                icon: Icon(
                  _obscurePassword
                      ? Icons.visibility_off_outlined
                      : Icons.visibility_outlined,
                ),
                onPressed: () =>
                    setState(() => _obscurePassword = !_obscurePassword),
              ),
            ),
          ),
          if (_error != null) ...[
            const SizedBox(height: 12),
            Text(
              _error!,
              style: TextStyle(color: Theme.of(context).colorScheme.error),
            ),
          ],
          const SizedBox(height: 18),
          FilledButton.icon(
            onPressed: _loading ? null : _authenticate,
            icon: _loading
                ? const SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Icon(Icons.login_rounded),
            label: Text(_registering ? 'Create personal account' : 'Sign in'),
          ),
          TextButton(
            onPressed: _loading
                ? null
                : () => setState(() {
                    _registering = !_registering;
                    _error = null;
                  }),
            child: Text(
              _registering
                  ? 'Already registered? Sign in'
                  : 'Create personal account',
            ),
          ),
          const SizedBox(height: 10),
          TextButton(
            onPressed: _loading ? null : _continueAsGuest,
            child: const Text('Continue as guest'),
          ),
        ],
      ),
    );
  }

  Future<void> _continueAsGuest() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      await _api.ensureGuestSession();
      final prefs = await SharedPreferences.getInstance();
      await prefs.setBool('onboarding_completed', true);
      if (mounted) context.go('/home');
    } catch (e) {
      if (mounted) {
        setState(() => _error = e is ApiException ? e.message : e.toString());
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _authenticate() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      if (_registering && _password.text.length < 6) {
        setState(() => _error = 'Use at least 6 characters for your password.');
        return;
      }
      final data = _registering
          ? await _api.register(_email.text.trim(), _password.text)
          : await _api.login(_email.text.trim(), _password.text);
      final user = Map<String, dynamic>.from(data['user'] as Map);
      if (!mounted) return;
      if (_api.userHasRole(user, 'counselor')) {
        context.go('/counselor-mode');
        return;
      }
      context.go('/home');
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = e is ApiException ? e.message : e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }
}
