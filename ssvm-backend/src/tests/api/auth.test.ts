import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { Role } from '@prisma/client';
import { createTestApp, getTestPrisma } from '../helpers/testApp';
import { UserFactory, SchoolFactory, StudentFactory } from '../helpers/factories';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { getEnv } from '../../config/env';
import { getAuthPrisma, resetAuthPrisma } from '../../lib/authPrisma';

const app = createTestApp();
const prisma = getTestPrisma();

describe('Auth API Routes', () => {
  beforeAll(() => { getEnv(); });
  let schoolId: string;
  let testUser: any;
  let testStudent: any;
  let validPassword = 'Password123!';

  beforeEach(async () => {
    // We assume the DB is truncated by setup.ts
    const school = await prisma.school.create({ data: SchoolFactory.build() });
    schoolId = school.id;

    const passwordHash = await bcrypt.hash(validPassword, 10);
    
    testUser = await prisma.user.create({
      data: UserFactory.build({ schoolId, passwordHash })
    });

    // Create a section for student
    const session = await prisma.academicSession.create({ data: { name: '2026-2027', startDate: new Date(), endDate: new Date(), schoolId } });
    const classRecord = await prisma.class.create({ data: { name: 'Class 1', schoolId, sessionId: session.id } });
    const section = await prisma.section.create({ data: { name: 'A', classId: classRecord.id } });

    const studentUser = await prisma.user.create({
      data: {
        email: `student_${Date.now()}@test.school`,
        name: 'Test Student',
        passwordHash,
        role: Role.STUDENT,
        schoolId,
        isActive: true,
      }
    });

    testStudent = await prisma.student.create({
      data: StudentFactory.build({ 
        schoolId, 
        sectionId: section.id, 
        password: passwordHash,
        userId: studentUser.id,
      })
    });
  });

  describe('POST /api/v1/auth/login', () => {
    it('returns 200 and sets cookies for valid staff login', async () => {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: testUser.email, password: validPassword });
      
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user).toBeDefined();
      expect(res.body.data.user.passwordHash).toBeUndefined(); // no password leaked
      
      const cookies = res.headers['set-cookie'] as unknown as string[];
      expect(cookies).toBeDefined();
      expect(cookies.some((c: string) => c.startsWith('school_access_token='))).toBe(true);
      expect(cookies.some((c: string) => c.startsWith('school_refresh_token='))).toBe(true);
      expect(cookies.some((c: string) => c.startsWith('access_token='))).toBe(false);
      expect(cookies.some((c: string) => c.startsWith('refresh_token='))).toBe(false);
    });

    it('allows a parent to sign in with their registered mobile number on the Parent Portal', async () => {
      const mobile = `98${String(Math.floor(10000000 + Math.random() * 89999999))}`;
      const formattedMobile = `+91 ${mobile.slice(0, 5)} ${mobile.slice(5)}`;
      const parentPasswordHash = await bcrypt.hash(validPassword, 10);
      const parent = await prisma.user.create({
        data: {
          email: `parent_${Date.now()}_${Math.random().toString(36).slice(2, 6)}@test.school`,
          name: 'Test Parent',
          passwordHash: parentPasswordHash,
          role: Role.PARENT,
          schoolId,
          phone: mobile,
          isActive: true,
        },
      });
      const guardian = await prisma.guardian.create({
        data: {
          schoolId,
          userId: parent.id,
          primaryName: 'Test Parent',
          primaryPhone: mobile,
        },
      });
      await prisma.student.update({
        where: { id: testStudent.id },
        data: { guardianId: guardian.id },
      });

      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: formattedMobile, password: validPassword, portal: 'parent-portal' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.role).toBe('PARENT');
      expect(res.body.data.user.guardian.students).toHaveLength(1);
      expect(res.body.data.user.guardian.students[0].id).toBe(testStudent.id);
    });

    it('does not allow mobile-number sign-in through a non-parent portal', async () => {
      const mobile = `97${String(Math.floor(10000000 + Math.random() * 89999999))}`;
      const parentPasswordHash = await bcrypt.hash(validPassword, 10);
      const parent = await prisma.user.create({
        data: {
          email: `parent_portal_${Date.now()}_${Math.random().toString(36).slice(2, 6)}@test.school`,
          name: 'Test Parent',
          passwordHash: parentPasswordHash,
          role: Role.PARENT,
          schoolId,
          phone: mobile,
          isActive: true,
        },
      });
      await prisma.guardian.create({
        data: {
          schoolId,
          userId: parent.id,
          primaryName: 'Test Parent',
          primaryPhone: mobile,
        },
      });

      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: mobile, password: validPassword, portal: 'erp-admin' });

      expect(res.status).toBe(401);
      expect(res.body.error).toContain('Invalid credentials');
    });

    it('returns 401 for wrong password', async () => {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: testUser.email, password: 'wrongpassword' });
      
      expect(res.status).toBe(401);
      expect(res.body.error).toContain('Invalid credentials');
    });

    it('returns 401 for non-existent email', async () => {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'nobody@example.com', password: validPassword });
      
      expect(res.status).toBe(401);
      expect(res.body.error).toContain('Invalid credentials'); // same message
    });

    it('returns 403 or 401 for inactive user', async () => {
      await prisma.user.update({ where: { id: testUser.id }, data: { isActive: false } });
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: testUser.email, password: validPassword });
      
      expect([401, 403]).toContain(res.status);
      expect(res.body.error).toMatch(/deactivated|disabled/i);
    });

    it('returns 400 for missing email', async () => {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ password: validPassword });
      
      expect(res.status).toBe(400);
    });

    it('returns 400 for missing password', async () => {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: testUser.email });
      
      expect(res.status).toBe(400);
    });

    it('returns 429 when rate limit is exceeded', async () => {
      // Assuming limit is 10. We send 11.
      for (let i = 0; i < 10; i++) {
        await request(app).post('/api/v1/auth/login').send({ email: testUser.email, password: 'wrongpassword' });
      }
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: testUser.email, password: validPassword });
      
      expect(res.status).toBe(429);
      expect(res.body.error).toMatch(/Too many|RATE_LIMIT_EXCEEDED|ACCOUNT_LOCKED/i);
    });
  });

  describe('POST /api/v1/auth/student/login', () => {
    it('returns 200 for valid student login', async () => {
      const res = await request(app)
        .post('/api/v1/auth/student/login')
        .send({ admissionNo: testStudent.admissionNo, password: validPassword });
      
      expect(res.status).toBe(200);
      expect(res.body.data.user).toBeDefined();
      expect(res.body.data.user.role).toBe('STUDENT');
    });
  });

  describe('POST /api/v1/auth/refresh', () => {
    let validRefreshToken: string;

    beforeEach(async () => {
      const env = getEnv();
      validRefreshToken = jwt.sign(
        { userId: testUser.id, role: testUser.role, schoolId: testUser.schoolId, type: 'refresh' }, 
        env.REFRESH_TOKEN_PRIVATE_KEY, 
        { algorithm: 'RS256', expiresIn: '7d', jwtid: 'some-jti' }
      );

      const { hashToken } = await import('../../lib/tokens');
      await prisma.refreshToken.create({
        data: {
          token: hashToken(validRefreshToken),
          userId: testUser.id,
          expiresAt: new Date(Date.now() + 7 * 86400 * 1000),
        }
      });
    });

    it('returns new access token for valid refresh token', async () => {
      const res = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', [`school_refresh_token=${validRefreshToken}`]);
      
      expect(res.status).toBe(200);
      const cookies = res.headers['set-cookie'] as unknown as string[];
      expect(cookies.some((c: string) => c.startsWith('school_access_token='))).toBe(true);
      expect(cookies.some((c: string) => c.startsWith('access_token='))).toBe(false);
    });

    it('returns 401 for expired refresh token', async () => {
      const expiredToken = jwt.sign(
        { userId: testUser.id }, 
        getEnv().REFRESH_TOKEN_PRIVATE_KEY, 
        { algorithm: 'RS256', expiresIn: '-1h', jwtid: 'some-jti2' }
      );
      const res = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', [`school_refresh_token=${expiredToken}`]);
      
      expect(res.status).toBe(401);
    });
    
    // Note: Reused refresh token test depends on the specific Redis tracking implementation
  });

  describe('POST /api/v1/auth/logout', () => {
    it('clears cookies on logout', async () => {
      const res = await request(app).post('/api/v1/auth/logout');
      expect(res.status).toBe(200);
      const cookies = res.headers['set-cookie'] as unknown as string[];
      expect(cookies.some((c: string) => c.includes('school_access_token=;'))).toBe(true);
      expect(cookies.some((c: string) => c.includes('school_refresh_token=;'))).toBe(true);
    });
  });

  describe('GET /api/v1/auth/me', () => {
    it('returns 401 when no token provided', async () => {
      const res = await request(app).get('/api/v1/auth/me');
      expect(res.status).toBe(401);
    });

    it('returns user data when authenticated', async () => {
      const token = jwt.sign(
        { userId: testUser.id, role: testUser.role, schoolId: testUser.schoolId, aud: 'SCHOOL' },
        getEnv().ACCESS_TOKEN_PRIVATE_KEY,
        { algorithm: 'RS256', expiresIn: '1h' }
      );

      const res = await request(app)
        .get('/api/v1/auth/me')
        .set('Cookie', [`school_access_token=${token}`]);

      expect(res.status).toBe(200);
      const returnedUser = res.body.data?.user || res.body.data;
      expect(returnedUser.id).toBe(testUser.id);
    });

    it('returns 401 when only the legacy generic access_token cookie is provided', async () => {
      const token = jwt.sign(
        { userId: testUser.id, role: testUser.role, schoolId: testUser.schoolId, aud: 'SCHOOL' },
        getEnv().ACCESS_TOKEN_PRIVATE_KEY,
        { algorithm: 'RS256', expiresIn: '1h' }
      );

      const res = await request(app)
        .get('/api/v1/auth/me')
        .set('Cookie', [`access_token=${token}`]);

      expect(res.status).toBe(401);
    });
  });

  describe('DATABASE_URL_AUTH dedicated role and failure enforcement', () => {
    it('proves auth connection runs as dedicated narrow role ssvm_auth (not superuser, not bypassrls)', async () => {
      const authPrisma = getAuthPrisma();
      const rows = await authPrisma.$queryRawUnsafe<
        Array<{ current_user: string; rolsuper: boolean; rolbypassrls: boolean }>
      >('SELECT current_user, r.rolsuper, r.rolbypassrls FROM pg_roles r WHERE r.rolname = current_user');

      expect(rows).toHaveLength(1);
      expect(rows[0].current_user).toBe('ssvm_auth');
      expect(rows[0].rolsuper).toBe(false);
      expect(rows[0].rolbypassrls).toBe(false);

      // Verify login runs cleanly under this dedicated narrow role
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: testUser.email, password: validPassword });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('proves ssvm_auth CANNOT update users.role (column-level privilege restricted)', async () => {
      const authPrisma = getAuthPrisma();
      await expect(
        authPrisma.$executeRawUnsafe(`UPDATE users SET role = 'SUPER_ADMIN' WHERE id = '${testUser.id}'`)
      ).rejects.toThrow(/permission denied/i);
    });

    it('proves ssvm_auth CANNOT read invoices (table privilege restricted)', async () => {
      const authPrisma = getAuthPrisma();
      await expect(
        authPrisma.$queryRawUnsafe(`SELECT * FROM invoices LIMIT 1`)
      ).rejects.toThrow(/permission denied/i);
    });

    it('proves ssvm_auth CANNOT insert into users (table privilege restricted)', async () => {
      const authPrisma = getAuthPrisma();
      await expect(
        authPrisma.$executeRawUnsafe(
          `INSERT INTO users (id, email, name, role, "schoolId") VALUES ('bad_user', 'hacker@evil.com', 'Hacker', 'SUPER_ADMIN', '${schoolId}')`
        )
      ).rejects.toThrow(/permission denied/i);
    });

    it('fails loudly when DATABASE_URL_AUTH is missing during auth operations', async () => {
      const originalAuthUrl = process.env.DATABASE_URL_AUTH;
      try {
        delete process.env.DATABASE_URL_AUTH;
        resetAuthPrisma();

        // Direct getAuthPrisma() call fails loudly
        expect(() => getAuthPrisma()).toThrow(/DATABASE_URL_AUTH environment variable is required/i);

        // Attempting login without DATABASE_URL_AUTH fails loudly (500)
        const res = await request(app)
          .post('/api/v1/auth/login')
          .send({ email: testUser.email, password: validPassword });

        expect(res.status).toBe(500);
      } finally {
        process.env.DATABASE_URL_AUTH = originalAuthUrl;
        resetAuthPrisma();
      }
    });
  });
});
