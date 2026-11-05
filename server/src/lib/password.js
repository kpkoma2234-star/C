import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { config } from '../config.js';

const LOWER = 'abcdefghijkmnopqrstuvwxyz';
const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const DIGITS = '23456789';
const SYMBOLS = '!@#$%^&*';
const ALL = LOWER + UPPER + DIGITS + SYMBOLS;

export function hashPassword(plain) {
  return bcrypt.hash(plain, config.bcryptRounds);
}

export function verifyPassword(plain, hash) {
  return bcrypt.compare(plain, hash);
}

/**
 * 生成一次性的临时密码，保证包含大小写、数字和符号。
 */
export function generatePassword(length = 14) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const chars = [randomChar(LOWER), randomChar(UPPER), randomChar(DIGITS), randomChar(SYMBOLS)];
    while (chars.length < length) chars.push(randomChar(ALL));
    shuffle(chars);
    return chars.join('');
  }
  throw new Error('临时密码生成失败');
}

function randomChar(charset) {
  return charset[crypto.randomInt(0, charset.length)];
}

function shuffle(items) {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    [items[i], items[j]] = [items[j], items[i]];
  }
}
