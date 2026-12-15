import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../models/rule_type.dart';
import '../providers/rules_provider.dart';
import '../services/health_service.dart';
import '../services/redaction_service.dart';

class _BackendStatusInfo {
  final BackendHealth? health;
  final MlScoringHealth? mlHealth;
  final OcrCapabilities? ocrStatus;
  final List<String> entities;

  _BackendStatusInfo({
    this.health,
    this.mlHealth,
    this.ocrStatus,
    this.entities = const [],
  });
}

class SettingsScreen extends StatefulWidget {
  const SettingsScreen({super.key});

  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> {
  late Future<_BackendStatusInfo> _statusFuture;

  @override
  void initState() {
    super.initState();
    _statusFuture = _fetchStatus();
  }

  Future<_BackendStatusInfo> _fetchStatus() async {
    BackendHealth? health;
    MlScoringHealth? mlHealth;
    OcrCapabilities? ocrStatus;
    List<String> entities = const [];

    await Future.wait([
      () async {
        try {
          health = await HealthService.fetchHealth();
        } catch (_) {}
      }(),
      () async {
        try {
          mlHealth = await HealthService.fetchMlScoringHealth();
        } catch (_) {}
      }(),
      () async {
        try {
          ocrStatus = await HealthService.fetchOcrStatus();
        } catch (_) {}
      }(),
      () async {
        try {
          entities = await HealthService.fetchSupportedEntities();
        } catch (_) {}
      }(),
    ]);

    return _BackendStatusInfo(
      health: health,
      mlHealth: mlHealth,
      ocrStatus: ocrStatus,
      entities: entities,
    );
  }

  Future<void> _showSyntheticPreview() async {
    try {
      final examples = await RedactionService.fetchSyntheticPreview();
      if (!mounted) return;
      showModalBottomSheet(
        context: context,
        backgroundColor: const Color(0xFF121212),
        builder: (ctx) => SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: ListView(
              shrinkWrap: true,
              children: [
                const Text('SYNTHETIC SUBSTITUTION EXAMPLES',
                    style: TextStyle(color: Color(0xFFF5C400), fontSize: 11, letterSpacing: 1)),
                const SizedBox(height: 12),
                for (final entry in examples.entries)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(entry.key, style: const TextStyle(color: Colors.white54, fontSize: 12)),
                        Text(entry.value, style: const TextStyle(color: Colors.white, fontSize: 12)),
                      ],
                    ),
                  ),
              ],
            ),
          ),
        ),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Could not load preview: $e')));
    }
  }

  @override
  Widget build(BuildContext context) {
    final rules = context.watch<RulesProvider>();
    final categories = <String>[];
    for (final r in allRules) {
      if (!categories.contains(r.category)) categories.add(r.category);
    }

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
                  const Text('SETTINGS',
                      style: TextStyle(fontSize: 24, fontWeight: FontWeight.w900, color: Colors.white)),
                  IconButton(
                    onPressed: () => setState(() => _statusFuture = _fetchStatus()),
                    icon: const Icon(Icons.refresh, color: Color(0xFFF5C400)),
                    tooltip: 'Refresh backend status',
                  ),
                ],
              ),
              const Text('Detection rules & engine', style: TextStyle(color: Colors.white54, fontSize: 12)),
              const SizedBox(height: 12),
              FutureBuilder<_BackendStatusInfo>(
                future: _statusFuture,
                builder: (context, snap) {
                  final info = snap.data;
                  final online = info?.health != null;
                  return Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: Colors.white.withValues(alpha: 0.03),
                      border: Border.all(color: Colors.white.withValues(alpha: 0.07)),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text(
                              online ? 'Backend v${info!.health!.version} (${info.health!.status})' : 'Backend offline',
                              style: TextStyle(
                                color: online ? const Color(0xFF4ade80) : const Color(0xFFB91C1C),
                                fontSize: 12,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                            if (info != null && info.entities.isNotEmpty)
                              Text('${info.entities.length} types',
                                  style: const TextStyle(color: Colors.white54, fontSize: 11)),
                          ],
                        ),
                        if (info?.ocrStatus != null) ...[
                          const SizedBox(height: 4),
                          Text(
                            'Hindi OCR: ${info!.ocrStatus!.hindiAvailable ? "Ready" : "Unavailable"}',
                            style: const TextStyle(color: Colors.white54, fontSize: 11),
                          ),
                        ],
                        SwitchListTile(
                          contentPadding: EdgeInsets.zero,
                          dense: true,
                          title: const Text('AI Context Scoring (Groq)', style: TextStyle(color: Colors.white, fontSize: 13)),
                          subtitle: Text(
                            info?.mlHealth?.message ?? 'Refines entity confidence with LLM context',
                            style: const TextStyle(color: Colors.white38, fontSize: 11),
                          ),
                          value: rules.mlScoringEnabled,
                          activeThumbColor: const Color(0xFFF5C400),
                          onChanged: (v) => rules.setMlScoringEnabled(v),
                        ),
                        Align(
                          alignment: Alignment.centerLeft,
                          child: TextButton(
                            style: TextButton.styleFrom(padding: EdgeInsets.zero, minimumSize: const Size(0, 30)),
                            onPressed: _showSyntheticPreview,
                            child: const Text('Preview synthetic examples →',
                                style: TextStyle(color: Color(0xFFF5C400), fontSize: 12)),
                          ),
                        ),
                      ],
                    ),
                  );
                },
              ),
              const SizedBox(height: 16),
              Text('CONFIDENCE THRESHOLD  ${(rules.threshold * 100).toStringAsFixed(0)}%',
                  style: const TextStyle(color: Color(0xFFF5C400), fontSize: 11, letterSpacing: 1)),
              Slider(
                value: rules.threshold,
                min: 0.1,
                max: 0.9,
                divisions: 8,
                activeColor: const Color(0xFFF5C400),
                inactiveColor: Colors.white.withValues(alpha: 0.1),
                onChanged: (v) => rules.setThreshold(v),
              ),
              const Text('Lower catches more, but with more false positives.',
                  style: TextStyle(color: Colors.white38, fontSize: 11)),
              const SizedBox(height: 12),
              Expanded(
                child: ListView(
                  children: [
                    for (final category in categories) ...[
                      Padding(
                        padding: const EdgeInsets.only(top: 16, bottom: 6),
                        child: Text(category.toUpperCase(),
                            style: const TextStyle(color: Color(0xFFF5C400), fontSize: 11, letterSpacing: 1)),
                      ),
                      for (final rule in allRules.where((r) => r.category == category))
                        SwitchListTile(
                          contentPadding: EdgeInsets.zero,
                          title: Text(rule.label, style: const TextStyle(color: Colors.white, fontSize: 14)),
                          value: rules.ruleValue(rule.id),
                          activeThumbColor: const Color(0xFFF5C400),
                          onChanged: (v) => rules.toggle(rule.id, v),
                        ),
                    ],
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}