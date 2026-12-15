import 'dart:io';
import 'dart:ui';

import 'package:flutter_test/flutter_test.dart';
import 'package:image/image.dart' as img;

import 'package:ciphera_mobile/models/entity.dart';
import 'package:ciphera_mobile/services/image_redaction_service.dart';
import 'package:ciphera_mobile/services/ocr_service.dart';

void main() {
  test('redacts matching OCR block and preserves pixels outside it', () async {
    final source = img.Image(width: 8, height: 6);
    img.fill(source, color: img.ColorRgb8(255, 255, 255));

    final file = File('${Directory.systemTemp.path}/redaction_test.png');
    await file.writeAsBytes(img.encodePng(source));
    addTearDown(() => file.delete());

    final output = await ImageRedactionService.redact(
      imagePath: file.path,
      ocrResult: const OcrResult(
        fullText: 'ID 1234',
        blocks: [OcrTextBlock(text: 'ID 1234', rect: Rect.fromLTRB(2, 1, 6, 4))],
      ),
      entities: [DetectedEntity(start: 3, end: 7, entityType: 'id', score: 1)],
      fullText: 'ID 1234',
    );

    final redacted = img.decodePng(output)!;
    expect(redacted.getPixel(2, 1).r, 0);
    expect(redacted.getPixel(5, 3).r, 0);
    expect(redacted.getPixel(1, 1).r, 255);
    expect(redacted.getPixel(6, 4).r, 255);
  });
}