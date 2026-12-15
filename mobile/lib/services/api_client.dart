import 'dart:convert';
import 'dart:io';
import 'dart:math';
import 'dart:typed_data';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import '../config/api_config.dart';
import 'token_storage.dart';

class ApiException implements Exception {
  final int statusCode;
  final String message;
  ApiException(this.statusCode, this.message);
  @override
  String toString() => 'ApiException($statusCode): $message';
}

class BinaryApiResponse {
  final Uint8List bytes;
  final Map<String, String> headers;
  const BinaryApiResponse({required this.bytes, required this.headers});
}

class ApiClient {
  @visibleForTesting
  static http.Client? clientOverride;

  static http.Client _client() => clientOverride ?? http.Client();

  static Uri _buildUri(String path, [Map<String, String>? queryParameters]) {
    final uri = Uri.parse('${ApiConfig.baseUrl}$path');
    if (queryParameters == null || queryParameters.isEmpty) return uri;
    return uri.replace(queryParameters: {
      ...uri.queryParameters,
      ...queryParameters,
    });
  }

  static Future<http.Response> _send(
    String method,
    String path, {
    Map<String, dynamic>? body,
    Map<String, String>? queryParameters,
    bool auth = false,
    bool retry = true,
  }) async {
    final uri = _buildUri(path, queryParameters);
    final headers = <String, String>{'Content-Type': 'application/json'};

    if (auth) {
      final token = await TokenStorage.getAccessToken();
      if (token != null) headers['Authorization'] = 'Bearer $token';
    }

    final encodedBody = body != null ? jsonEncode(body) : null;
    final client = _client();
    http.Response response;

    try {
      switch (method) {
        case 'POST':
          response = await client.post(uri, headers: headers, body: encodedBody);
          break;
        case 'GET':
          response = await client.get(uri, headers: headers);
          break;
        case 'DELETE':
          response = await client.delete(uri, headers: headers, body: encodedBody);
          break;
        default:
          throw ApiException(0, 'Unsupported method $method');
      }
    } finally {
      if (clientOverride == null) client.close();
    }

    if (response.statusCode == 401 && auth && retry) {
      final refreshed = await _tryRefresh();
      if (refreshed) {
        return _send(
          method,
          path,
          body: body,
          queryParameters: queryParameters,
          auth: auth,
          retry: false,
        );
      }
    }

    return response;
  }

  static Future<http.Response> _sendMultipart(
    String path, {
    required String filePath,
    String fileField = 'file',
    Map<String, String> fields = const {},
    bool auth = false,
    bool retry = true,
  }) async {
    final file = File(filePath);
    final fileBytes = await file.readAsBytes();
    final filename = file.uri.pathSegments.isNotEmpty ? file.uri.pathSegments.last : 'upload.bin';
    return _sendMultipartBytesPayload(
      path,
      fileBytes: fileBytes,
      filename: filename,
      fileField: fileField,
      fields: fields,
      auth: auth,
      retry: retry,
    );
  }

  static Future<http.Response> _sendMultipartBytesPayload(
    String path, {
    required Uint8List fileBytes,
    required String filename,
    String fileField = 'file',
    Map<String, String> fields = const {},
    bool auth = false,
    bool retry = true,
  }) async {
    final uri = _buildUri(path);
    final boundary = '----CipheraBoundary${DateTime.now().microsecondsSinceEpoch}${Random().nextInt(99999)}';
    final contentType = _inferMimeType(filename);

    final builder = BytesBuilder(copy: false);
    for (final entry in fields.entries) {
      builder.add(utf8.encode('--$boundary\r\n'));
      builder.add(utf8.encode('Content-Disposition: form-data; name="${entry.key}"\r\n\r\n'));
      builder.add(utf8.encode('${entry.value}\r\n'));
    }

    builder.add(utf8.encode('--$boundary\r\n'));
    builder.add(utf8.encode('Content-Disposition: form-data; name="$fileField"; filename="$filename"\r\n'));
    builder.add(utf8.encode('Content-Type: $contentType\r\n\r\n'));
    builder.add(fileBytes);
    builder.add(utf8.encode('\r\n--$boundary--\r\n'));

    final request = http.Request('POST', uri)
      ..headers['Content-Type'] = 'multipart/form-data; boundary=$boundary'
      ..bodyBytes = builder.takeBytes();

    if (auth) {
      final token = await TokenStorage.getAccessToken();
      if (token != null) request.headers['Authorization'] = 'Bearer $token';
    }

    final client = _client();
    http.Response response;
    try {
      final streamed = await client.send(request);
      response = await http.Response.fromStream(streamed);
    } finally {
      if (clientOverride == null) client.close();
    }

    if (response.statusCode == 401 && auth && retry) {
      final refreshed = await _tryRefresh();
      if (refreshed) {
        return _sendMultipartBytesPayload(
          path,
          fileBytes: fileBytes,
          filename: filename,
          fileField: fileField,
          fields: fields,
          auth: auth,
          retry: false,
        );
      }
    }

    return response;
  }

  static String _inferMimeType(String filename) {
    final lower = filename.toLowerCase();
    if (lower.endsWith('.pdf')) return 'application/pdf';
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
    if (lower.endsWith('.webp')) return 'image/webp';
    if (lower.endsWith('.bmp')) return 'image/bmp';
    if (lower.endsWith('.tif') || lower.endsWith('.tiff')) return 'image/tiff';
    return 'application/octet-stream';
  }

  static Future<bool> _tryRefresh() async {
    final refreshToken = await TokenStorage.getRefreshToken();
    if (refreshToken == null) return false;

    final uri = _buildUri('/api/v3/auth/refresh');
    final client = _client();
    try {
      final response = await client.post(
        uri,
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({'refresh_token': refreshToken}),
      );

      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        await TokenStorage.saveTokens(access: data['access_token'], refresh: data['refresh_token']);
        return true;
      }
      return false;
    } finally {
      if (clientOverride == null) client.close();
    }
  }

  static Future<Map<String, dynamic>> post(
    String path,
    Map<String, dynamic> body, {
    Map<String, String>? queryParameters,
    bool auth = false,
  }) async {
    final response = await _send('POST', path, body: body, queryParameters: queryParameters, auth: auth);
    return _decode(response);
  }

  static Future<Map<String, dynamic>> get(
    String path, {
    Map<String, String>? queryParameters,
    bool auth = false,
  }) async {
    final response = await _send('GET', path, queryParameters: queryParameters, auth: auth);
    return _decode(response);
  }

  static Future<Map<String, dynamic>> delete(
    String path, {
    Map<String, String>? queryParameters,
    bool auth = false,
  }) async {
    final response = await _send('DELETE', path, queryParameters: queryParameters, auth: auth);
    return _decode(response);
  }

  static Future<BinaryApiResponse> postBytes(
    String path,
    Map<String, dynamic> body, {
    bool auth = false,
  }) async {
    final response = await _send('POST', path, body: body, auth: auth);
    _ensureSuccess(response);
    return BinaryApiResponse(bytes: response.bodyBytes, headers: response.headers);
  }

  static Future<Map<String, dynamic>> postMultipart(
    String path, {
    required String filePath,
    String fileField = 'file',
    Map<String, String> fields = const {},
    bool auth = false,
  }) async {
    final response = await _sendMultipart(
      path,
      filePath: filePath,
      fileField: fileField,
      fields: fields,
      auth: auth,
    );
    return _decode(response);
  }

  static Future<BinaryApiResponse> postMultipartBytes(
    String path, {
    required String filePath,
    String fileField = 'file',
    Map<String, String> fields = const {},
    bool auth = false,
  }) async {
    final response = await _sendMultipart(
      path,
      filePath: filePath,
      fileField: fileField,
      fields: fields,
      auth: auth,
    );
    _ensureSuccess(response);
    return BinaryApiResponse(bytes: response.bodyBytes, headers: response.headers);
  }

  static void _ensureSuccess(http.Response response) {
    if (response.statusCode >= 200 && response.statusCode < 300) return;
    String message = 'Request failed (${response.statusCode})';
    try {
      final data = jsonDecode(response.body);
      message = data['detail']?.toString() ?? message;
    } catch (_) {}
    throw ApiException(response.statusCode, message);
  }

  static Map<String, dynamic> _decode(http.Response response) {
    _ensureSuccess(response);
    if (response.body.isEmpty) return {};
    return jsonDecode(response.body) as Map<String, dynamic>;
  }
}