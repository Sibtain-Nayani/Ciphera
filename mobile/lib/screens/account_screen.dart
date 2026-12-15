import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../models/user.dart';
import '../providers/auth_provider.dart';
import '../services/auth_service.dart';

class AccountScreen extends StatefulWidget {
  const AccountScreen({super.key});

  @override
  State<AccountScreen> createState() => _AccountScreenState();
}

class _AccountScreenState extends State<AccountScreen> {
  Future<(List<AuthSessionInfo>, OrganisationInfo?)>? _accountFuture;

  @override
  void initState() {
    super.initState();
    final auth = context.read<AuthProvider>();
    if (!auth.isGuest) {
      _accountFuture = _loadDetails();
    }
  }

  Future<(List<AuthSessionInfo>, OrganisationInfo?)> _loadDetails() async {
    final sessions = await AuthService.fetchSessions().catchError((_) => <AuthSessionInfo>[]);
    final org = await AuthService.fetchMyOrganisation().catchError((_) => null);
    return (sessions, org);
  }

  void _showChangePasswordDialog() {
    final currCtrl = TextEditingController();
    final nextCtrl = TextEditingController();
    String? errorMsg;
    bool busy = false;

    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          backgroundColor: const Color(0xFF121212),
          title: const Text('Change Password', style: TextStyle(color: Colors.white)),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: currCtrl,
                obscureText: true,
                style: const TextStyle(color: Colors.white),
                decoration: const InputDecoration(
                  labelText: 'Current password',
                  labelStyle: TextStyle(color: Colors.white54),
                ),
              ),
              TextField(
                controller: nextCtrl,
                obscureText: true,
                style: const TextStyle(color: Colors.white),
                decoration: const InputDecoration(
                  labelText: 'New password (min 8 chars)',
                  labelStyle: TextStyle(color: Colors.white54),
                ),
              ),
              if (errorMsg != null) ...[
                const SizedBox(height: 8),
                Text(errorMsg!, style: const TextStyle(color: Color(0xFFB91C1C), fontSize: 12)),
              ],
            ],
          ),
          actions: [
            TextButton(
              onPressed: busy ? null : () => Navigator.pop(ctx),
              child: const Text('Cancel'),
            ),
            ElevatedButton(
              style: ElevatedButton.styleFrom(
                backgroundColor: const Color(0xFFF5C400),
                foregroundColor: Colors.black,
              ),
              onPressed: busy
                  ? null
                  : () async {
                      if (nextCtrl.text.length < 8) {
                        setDialogState(() => errorMsg = 'Password must be at least 8 characters');
                        return;
                      }
                      setDialogState(() {
                        busy = true;
                        errorMsg = null;
                      });
                      try {
                        await context.read<AuthProvider>().changePassword(
                              currentPassword: currCtrl.text,
                              newPassword: nextCtrl.text,
                            );
                        if (ctx.mounted) Navigator.pop(ctx);
                      } catch (e) {
                        setDialogState(() {
                          busy = false;
                          errorMsg = e.toString();
                        });
                      }
                    },
              child: Text(busy ? 'Updating…' : 'Update'),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();
    final user = auth.user;

    return Scaffold(
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(18),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text('ACCOUNT',
                      style: TextStyle(fontSize: 24, fontWeight: FontWeight.w900, color: Colors.white)),
                  if (!auth.isGuest)
                    IconButton(
                      onPressed: () => setState(() => _accountFuture = _loadDetails()),
                      icon: const Icon(Icons.refresh, color: Color(0xFFF5C400)),
                    ),
                ],
              ),
              const SizedBox(height: 16),
              Expanded(
                child: auth.isGuest ? _buildGuestPrompt(context) : _buildProfile(context, user, auth),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildGuestPrompt(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: const Color(0xFFF5C400).withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(8),
      ),
      child: const Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          Text('You are browsing as a guest.',
              style: TextStyle(color: Colors.white, fontSize: 14, fontWeight: FontWeight.w600)),
          SizedBox(height: 6),
          Text('Sign up to save your account, sync stats, and unlock export.',
              style: TextStyle(color: Colors.white54, fontSize: 12)),
        ],
      ),
    );
  }

  Widget _buildProfile(BuildContext context, CipheraUser? user, AuthProvider auth) {
    return ListView(
      children: [
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: Colors.white.withValues(alpha: 0.03),
            border: Border.all(color: Colors.white.withValues(alpha: 0.07)),
            borderRadius: BorderRadius.circular(8),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _row('Name', user?.fullName ?? '—'),
              const Divider(color: Colors.white12, height: 20),
              _row('Email', user?.email ?? '—'),
              const Divider(color: Colors.white12, height: 20),
              _row('Plan', (user?.plan ?? 'free').toUpperCase()),
            ],
          ),
        ),
        const SizedBox(height: 14),
        FutureBuilder<(List<AuthSessionInfo>, OrganisationInfo?)>(
          future: _accountFuture,
          builder: (context, snapshot) {
            final sessions = snapshot.data?.$1 ?? const <AuthSessionInfo>[];
            final org = snapshot.data?.$2;
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (org != null) ...[
                  Container(
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(
                      color: Colors.white.withValues(alpha: 0.03),
                      border: Border.all(color: Colors.white.withValues(alpha: 0.07)),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text('ORGANISATION',
                            style: TextStyle(color: Color(0xFFF5C400), fontSize: 11, letterSpacing: 1)),
                        const SizedBox(height: 8),
                        _row('Name', org.name),
                        const Divider(color: Colors.white12, height: 16),
                        _row('Role', org.yourRole.toUpperCase()),
                        const Divider(color: Colors.white12, height: 16),
                        _row('Members', org.memberCount.toString()),
                      ],
                    ),
                  ),
                  const SizedBox(height: 14),
                ],
                if (sessions.isNotEmpty) ...[
                  const Text('ACTIVE SESSIONS',
                      style: TextStyle(color: Color(0xFFF5C400), fontSize: 11, letterSpacing: 1)),
                  const SizedBox(height: 8),
                  for (final s in sessions)
                    Container(
                      margin: const EdgeInsets.only(bottom: 8),
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: Colors.white.withValues(alpha: 0.03),
                        border: Border.all(color: Colors.white.withValues(alpha: 0.07)),
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(s.deviceHint?.isNotEmpty == true ? s.deviceHint! : 'Ciphera Session',
                              style: const TextStyle(color: Colors.white, fontSize: 13, fontWeight: FontWeight.w600)),
                          const SizedBox(height: 2),
                          Text('IP: ${s.ipAddress ?? "unknown"} · Last used: ${s.lastUsedAt}',
                              style: const TextStyle(color: Colors.white54, fontSize: 11)),
                        ],
                      ),
                    ),
                ],
              ],
            );
          },
        ),
        const SizedBox(height: 12),
        OutlinedButton(
          onPressed: _showChangePasswordDialog,
          style: OutlinedButton.styleFrom(side: BorderSide(color: Colors.white.withValues(alpha: 0.2))),
          child: const Text('Change Password', style: TextStyle(color: Colors.white)),
        ),
        const SizedBox(height: 8),
        OutlinedButton(
          onPressed: () => auth.logout(),
          style: OutlinedButton.styleFrom(side: BorderSide(color: Colors.white.withValues(alpha: 0.2))),
          child: const Text('Logout', style: TextStyle(color: Colors.white)),
        ),
        const SizedBox(height: 8),
        OutlinedButton(
          onPressed: () => auth.logoutAll(),
          style: OutlinedButton.styleFrom(side: const BorderSide(color: Color(0xFFB91C1C))),
          child: const Text('Logout All Devices', style: TextStyle(color: Color(0xFFB91C1C))),
        ),
      ],
    );
  }

  Widget _row(String label, String value) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(label, style: const TextStyle(color: Colors.white54, fontSize: 12)),
        Flexible(
          child: Text(value,
              textAlign: TextAlign.end,
              style: const TextStyle(color: Colors.white, fontSize: 13, fontWeight: FontWeight.w600)),
        ),
      ],
    );
  }
}