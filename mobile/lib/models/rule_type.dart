class RuleDef {
  final String id;
  final String label;
  final String category;
  final String backendEntityType;
  const RuleDef({
    required this.id,
    required this.label,
    required this.category,
    required this.backendEntityType,
  });
}

const List<RuleDef> allRules = [
  RuleDef(id: 'aadhaar', label: 'Aadhaar', category: 'Indian PII', backendEntityType: 'AADHAAR_NUMBER'),
  RuleDef(id: 'pan', label: 'PAN', category: 'Indian PII', backendEntityType: 'PAN_NUMBER'),
  RuleDef(id: 'gst', label: 'GST / GSTIN', category: 'Indian PII', backendEntityType: 'GST_NUMBER'),
  RuleDef(id: 'ifsc', label: 'IFSC', category: 'Indian PII', backendEntityType: 'IFSC_CODE'),
  RuleDef(id: 'voterid', label: 'Voter ID', category: 'Indian PII', backendEntityType: 'VOTER_ID'),
  RuleDef(id: 'passport', label: 'Passport', category: 'Indian PII', backendEntityType: 'IN_PASSPORT'),
  RuleDef(id: 'vehiclereg', label: 'Vehicle Registration', category: 'Indian PII', backendEntityType: 'IN_VEHICLE_REG'),
  RuleDef(id: 'upi', label: 'UPI ID', category: 'Indian PII', backendEntityType: 'UPI_ID'),
  RuleDef(id: 'bankaccount', label: 'Bank Account', category: 'Indian PII', backendEntityType: 'BANK_ACCOUNT'),
  RuleDef(id: 'drivinglicence', label: 'Driving Licence', category: 'Indian PII', backendEntityType: 'DRIVING_LICENCE'),
  RuleDef(id: 'pincode', label: 'PIN Code', category: 'Indian PII', backendEntityType: 'PIN_CODE'),
  RuleDef(id: 'person', label: 'Names', category: 'Identity', backendEntityType: 'PERSON'),
  RuleDef(id: 'email_address', label: 'Email', category: 'Identity', backendEntityType: 'EMAIL_ADDRESS'),
  RuleDef(id: 'phone_number', label: 'Phone', category: 'Identity', backendEntityType: 'PHONE_NUMBER'),
  RuleDef(id: 'dob', label: 'Date of Birth', category: 'Identity', backendEntityType: 'DATE_OF_BIRTH'),
  RuleDef(id: 'date_time', label: 'General Dates', category: 'Identity', backendEntityType: 'DATE_TIME'),
  RuleDef(id: 'credit_card', label: 'Credit Card', category: 'Financial', backendEntityType: 'CREDIT_CARD'),
  RuleDef(id: 'us_ssn', label: 'SSN / TIN', category: 'Financial', backendEntityType: 'US_SSN'),
  RuleDef(id: 'url', label: 'URLs', category: 'Network', backendEntityType: 'URL'),
  RuleDef(id: 'ip_address', label: 'IP Addresses', category: 'Network', backendEntityType: 'IP_ADDRESS'),
];

final Map<String, String> backendTypeToRuleId = {
  for (final r in allRules) r.backendEntityType: r.id,
  'AADHAAR': 'aadhaar',
  'PAN': 'pan',
  'GST': 'gst',
  'IFSC': 'ifsc',
  'UPI': 'upi',
  'PASSPORT_NUMBER': 'passport',
  'VEHICLE_REGISTRATION': 'vehiclereg',
};