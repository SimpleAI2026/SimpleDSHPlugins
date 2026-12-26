import { readFileSync } from 'node:fs';

function typeMatches(value, type) {
  if (type === 'array') return Array.isArray(value);
  if (type === 'object') return value !== null && typeof value === 'object' && !Array.isArray(value);
  if (type === 'integer') return Number.isInteger(value);
  return typeof value === type;
}

export function validateSchema(value, schema, path = '$') {
  const errors = [];
  if (schema.$ref) return errors;
  if (schema.const !== undefined && value !== schema.const) {
    errors.push(`${path}: expected ${JSON.stringify(schema.const)}`);
  }
  if (schema.enum && !schema.enum.includes(value)) {
    errors.push(`${path}: expected one of ${schema.enum.join(', ')}`);
  }
  if (schema.type && !typeMatches(value, schema.type)) {
    errors.push(`${path}: expected ${schema.type}`);
    return errors;
  }
  if (typeof value === 'string') {
    if (schema.minLength && value.length < schema.minLength) errors.push(`${path}: string is empty`);
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) errors.push(`${path}: invalid format`);
  }
  if (Array.isArray(value)) {
    if (schema.minItems && value.length < schema.minItems) errors.push(`${path}: too few items`);
    if (schema.uniqueItems && new Set(value.map((item) => JSON.stringify(item))).size !== value.length) {
      errors.push(`${path}: items must be unique`);
    }
    if (schema.items) {
      const itemSchema = resolveSchema(schema.items, schema);
      value.forEach((item, index) => errors.push(...validateSchema(item, itemSchema, `${path}[${index}]`)));
    }
  }
  if (schema.type === 'object' && value && typeof value === 'object') {
    for (const key of schema.required ?? []) {
      if (!(key in value)) errors.push(`${path}.${key}: required`);
    }
    for (const [key, child] of Object.entries(value)) {
      const childSchema = schema.properties?.[key];
      if (!childSchema) {
        if (schema.additionalProperties === false) errors.push(`${path}.${key}: unknown property`);
        continue;
      }
      errors.push(...validateSchema(child, childSchema, `${path}.${key}`));
    }
  }
  return errors;
}

function resolveSchema(schema, root) {
  if (!schema.$ref) return schema;
  if (schema.$ref.startsWith('#/$defs/')) {
    return root.$defs?.[schema.$ref.slice(8)] ?? schema;
  }
  return schema;
}

export function validateManifest(manifest, schema) {
  const errors = [];
  function visit(value, currentSchema, path) {
    if (currentSchema.$ref?.startsWith('#/$defs/')) {
      currentSchema = schema.$defs[currentSchema.$ref.slice(8)];
    }
    if (currentSchema.items?.$ref) {
      const itemSchema = schema.$defs[currentSchema.items.$ref.slice(8)];
      const copy = { ...currentSchema, items: itemSchema };
      errors.push(...validateSchema(value, copy, path));
      return;
    }
    errors.push(...validateSchema(value, currentSchema, path));
  }
  visit(manifest, schema);
  const featureIds = new Set();
  for (const [index, feature] of (manifest.features ?? []).entries()) {
    if (featureIds.has(feature.id)) errors.push(`$.features[${index}].id: duplicate ${feature.id}`);
    featureIds.add(feature.id);
    if (!manifest.capabilities?.includes(feature.capability)) {
      errors.push(`$.features[${index}].capability: unknown ${feature.capability}`);
    }
  }
  for (const [index, file] of (manifest.files ?? []).entries()) {
    for (const feature of file.features ?? []) {
      if (!featureIds.has(feature)) errors.push(`$.files[${index}].features: unknown ${feature}`);
    }
  }
  return errors;
}

export function loadAndValidateManifest(manifestPath, schemaPath) {
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const schema = JSON.parse(readFileSync(schemaPath, 'utf8'));
  const errors = validateManifest(manifest, schema);
  if (errors.length > 0) throw new Error(`Manifest validation failed:\n${errors.join('\n')}`);
  return manifest;
}
