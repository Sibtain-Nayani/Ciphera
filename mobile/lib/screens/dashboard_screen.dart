import 'dart:io';
import 'package:flutter/material.dart';
import 'package:path_provider/path_provider.dart';
import 'package:provider/provider.dart';
import 'package:share_plus/share_plus.dart';
import '../models/dashboard_stats.dart';
import '../providers/auth_provider.dart';
import '../services/dashboard_service.dart';

class _DashboardPayload {
  final DashboardStats stats;
  final Map<String, dynamic> metrics;
  final List<AuditLogItem> logs;
  final List<AuditReportRecord> reports;

  _DashboardPayload({
    required this.stats,
    required this.metrics,
    required this.logs,
    required this.reports,
  });
}

class DashboardScreen extends StatefulWidget {
  const DashboardScreen({super.key});

  @override
  State<DashboardScreen> createState() => _DashboardScreenState();
}

class _DashboardScreenState extends State<DashboardScreen> {
  Future<_DashboardPayload>? _dataFuture;
  bool _busyReport = false;

  @override
  void initState() {
    super.initState();
    final auth = context.read<AuthProvider>();
    if (!auth.isGuest) {
      _dataFuture = _loadAll();
    }
  }

  Future<_DashboardPayload> _loadAll() async {
    final results = await Future.wait([
      DashboardService.fetchStats(),
      DashboardService.fetchMetrics(),
      DashboardService.fetchLogs(limit: 25),
      DashboardService.fetchReportHistory(),
    ]);
    return _DashboardPayload(
      stats: results[0] as DashboardStats,
      metrics: results[1] as Map<String, dynamic>,
      logs: results[2] as List<AuditLogItem>,
      reports: results[3] as List<AuditReportRecord>,
    );
  }

  void _refresh() {
    setState(() {
      _dataFuture = _loadAll();
    });
  }

  Future<void> _deleteLog(String id) async {
    try {
      await DashboardService.deleteLog(id);
      _refresh();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Delete failed: $e')));
    }
  }

  Future<void> _clearAll() async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: const Color(0xFF121212),
        title: const Text('Clear all audit logs?', style: TextStyle(color: Colors.white)),
        content: const Text('This removes all audit entries for this session on the server.',
            style: TextStyle(color: Colors.white70)),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          TextButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Clear all', style: TextStyle(color: Color(0xFFB91C1C))),
          ),
        ],
      ),
    );
    if (confirm != true) return;
    try {
      await DashboardService.clearAllLogs();
      _refresh();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Clear failed: $e')));
    }
  }

  Future<void> _exportSignedReport(List<AuditLogItem> logs) async {
    if (_busyReport) return;
    setState(() => _busyReport = true);
    try {
      final report = await DashboardService.generateReport(
        reportTitle: 'Ciphera Mobile Compliance Report',
        logs: logs.isNotEmpty ? logs : null,
      );
      final tempDir = await getTemporaryDirectory();
      final file = File('${tempDir.path}/ciphera_audit_${DateTime.now().millisecondsSinceEpoch}.pdf');
      await file.writeAsBytes(report.bytes);

      if (!mounted) return;
      final box = context.findRenderObject() as RenderBox?;
      final origin = box != null ? box.localToGlobal(Offset.zero) & box.size : const Rect.fromLTWH(0, 0, 100, 100);
      await Share.shareXFiles(
        [XFile(file.path)],
        text: 'Signed Audit Report ${report.reportId} (${report.contentHash.isNotEmpty ? report.contentHash.substring(0, 12) : ""})',
        sharePositionOrigin: origin,
      );
      _refresh();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Report failed: $e')));
    } finally {
      if (mounted) setState(() => _busyReport = false);
    }
  }

  Future<void> _verifyHash(String hash) async {
    try {
      final res = await DashboardService.verifyReportHash(hash);
      if (!mounted) return;
      showDialog(
        context: context,
        builder: (ctx) => AlertDialog(
          backgroundColor: const Color(0xFF121212),
          title: const Text('Report Verified', style: TextStyle(color: Color(0xFF4ade80))),
          content: Text(
            'ID: ${res.reportId}\nTitle: ${res.reportTitle}\nDocs: ${res.documentCount} · Entities: ${res.entityCount}\nHash: ${res.contentHash}',
            style: const TextStyle(color: Colors.white70, fontSize: 12),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('OK')),
          ],
        ),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Verification failed: $e')));
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();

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
                  const Text('DASHBOARD',
                      style: TextStyle(fontSize: 24, fontWeight: FontWeight.w900, color: Colors.white)),
                  if (!auth.isGuest)
                    IconButton(
                      onPressed: _refresh,
                      icon: const Icon(Icons.refresh, color: Color(0xFFF5C400)),
                      tooltip: 'Refresh dashboard',
                    ),
                ],
              ),
              const SizedBox(height: 4),
              Text(
                auth.isGuest
                    ? 'Guest session'
                    : 'Welcome back${auth.user?.fullName.isNotEmpty == true ? ", ${auth.user!.fullName}" : ""}',
                style: const TextStyle(color: Colors.white54, fontSize: 12),
              ),
              const SizedBox(height: 16),
              Expanded(
                child: auth.isGuest ? _buildGuestState() : _buildAuthedState(),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildGuestState() {
    return const Center(
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Text("Guest sessions don't sync stats to the server.",
              textAlign: TextAlign.center, style: TextStyle(color: Colors.white54, fontSize: 13)),
          SizedBox(height: 12),
          Text('Sign up to track documents secured over time.',
              textAlign: TextAlign.center, style: TextStyle(color: Color(0xFFF5C400), fontSize: 12)),
        ],
      ),
    );
  }

  Widget _buildAuthedState() {
    return FutureBuilder<_DashboardPayload>(
      future: _dataFuture,
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }
        if (snapshot.hasError) {
          return Center(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Text('Could not load stats: ${snapshot.error}',
                    textAlign: TextAlign.center,
                    style: const TextStyle(color: Color(0xFFB91C1C), fontSize: 12)),
                const SizedBox(height: 12),
                OutlinedButton(onPressed: _refresh, child: const Text('Retry')),
              ],
            ),
          );
        }

        final payload = snapshot.data!;
        final stats = payload.stats;
        final docsCount = stats.documentsSecured > 0
            ? stats.documentsSecured
            : (payload.metrics['total_documents_secured'] as num?)?.toInt() ?? 0;
        final entitiesCount = stats.entitiesMasked > 0
            ? stats.entitiesMasked
            : (payload.metrics['total_entities_masked'] as num?)?.toInt() ?? 0;

        return RefreshIndicator(
          onRefresh: () async => _refresh(),
          child: ListView(
            children: [
              Row(
                children: [
                  Expanded(child: _statCard('DOCS SECURED', docsCount.toString())),
                  const SizedBox(width: 10),
                  Expanded(child: _statCard('ENTITIES MASKED', entitiesCount.toString())),
                ],
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(child: _statCard('SUCCESS RATE', '${stats.successRate.toStringAsFixed(0)}%')),
                  const SizedBox(width: 10),
                  Expanded(child: _statCard('TOP ENTITY', stats.topEntityType, smallValue: true)),
                ],
              ),
              const SizedBox(height: 14),
              Row(
                children: [
                  Expanded(
                    child: ElevatedButton.icon(
                      onPressed: _busyReport || payload.logs.isEmpty
                          ? null
                          : () => _exportSignedReport(payload.logs),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: const Color(0xFFF5C400),
                        foregroundColor: Colors.black,
                      ),
                      icon: const Icon(Icons.verified_outlined, size: 18),
                      label: Text(_busyReport ? 'Generating…' : 'Export Signed Audit PDF'),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 18),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text('RECENT AUDIT LOGS',
                      style: TextStyle(color: Color(0xFFF5C400), fontSize: 11, letterSpacing: 1)),
                  if (payload.logs.isNotEmpty)
                    TextButton(
                      onPressed: _clearAll,
                      child: const Text('Clear all', style: TextStyle(color: Colors.white54, fontSize: 11)),
                    ),
                ],
              ),
              if (payload.logs.isEmpty)
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 12),
                  child: Text('No audit runs logged yet.', style: TextStyle(color: Colors.white38, fontSize: 12)),
                )
              else
                for (final log in payload.logs)
                  Container(
                    margin: const EdgeInsets.only(bottom: 8),
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: Colors.white.withValues(alpha: 0.03),
                      border: Border.all(color: Colors.white.withValues(alpha: 0.07)),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(log.name, style: const TextStyle(color: Colors.white, fontSize: 13, fontWeight: FontWeight.w600)),
                              const SizedBox(height: 2),
                              Text('${log.date} · ${log.entitiesDiscovered} entities · ${log.status}',
                                  style: const TextStyle(color: Colors.white54, fontSize: 11)),
                            ],
                          ),
                        ),
                        IconButton(
                          icon: const Icon(Icons.delete_outline, color: Colors.white38, size: 18),
                          onPressed: () => _deleteLog(log.id),
                        ),
                      ],
                    ),
                  ),
              if (payload.reports.isNotEmpty) ...[
                const SizedBox(height: 16),
                const Text('SIGNED REPORT LEDGER',
                    style: TextStyle(color: Color(0xFFF5C400), fontSize: 11, letterSpacing: 1)),
                const SizedBox(height: 8),
                for (final r in payload.reports.take(5))
                  Container(
                    margin: const EdgeInsets.only(bottom: 8),
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: Colors.white.withValues(alpha: 0.03),
                      border: Border.all(color: Colors.white.withValues(alpha: 0.07)),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(r.reportId, style: const TextStyle(color: Colors.white, fontSize: 13, fontWeight: FontWeight.w600)),
                              Text('${r.documentCount} docs · ${r.entityCount} entities',
                                  style: const TextStyle(color: Colors.white54, fontSize: 11)),
                            ],
                          ),
                        ),
                        TextButton(
                          onPressed: () => _verifyHash(r.contentHash),
                          child: const Text('Verify', style: TextStyle(color: Color(0xFF4ade80), fontSize: 12)),
                        ),
                      ],
                    ),
                  ),
              ],
            ],
          ),
        );
      },
    );
  }

  Widget _statCard(String label, String value, {bool smallValue = false}) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: Colors.white.withValues(alpha: 0.03),
        border: Border.all(color: Colors.white.withValues(alpha: 0.07)),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: const TextStyle(color: Colors.white54, fontSize: 9)),
          const SizedBox(height: 6),
          Text(
            value,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              color: const Color(0xFFF5C400),
              fontSize: smallValue ? 15 : 28,
              fontWeight: FontWeight.w900,
            ),
          ),
        ],
      ),
    );
  }
}