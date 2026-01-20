export const swaggerDocument = {
  openapi: '3.0.0',
  info: {
    title: 'Hyper-V Portal API',
    version: '1.0.0',
    description: 'Hyper-V Portal Backend API Documentation',
  },
  servers: [
    {
      url: 'http://localhost:7000/api/v1',
      description: 'Development server (HTTP)',
    },
    {
      url: 'https://localhost:7443/api/v1',
      description: 'Development server (HTTPS)',
    },
  ],
  tags: [
    { name: 'Auth', description: '인증 관련 API' },
    { name: 'Users', description: '사용자 관리 API' },
    { name: 'Servers', description: '서버 관리 API' },
    { name: 'VMs', description: 'VM 관리 API' },
    { name: 'Snapshots', description: '스냅샷 관리 API' },
    { name: 'Dashboard', description: '대시보드 API' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
    },
    schemas: {
      User: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          username: { type: 'string' },
          role: { type: 'string', enum: ['admin', 'user'] },
          created_at: { type: 'string', format: 'date-time' },
          updated_at: { type: 'string', format: 'date-time' },
        },
      },
      LoginRequest: {
        type: 'object',
        required: ['username', 'password'],
        properties: {
          username: { type: 'string', example: 'admin' },
          password: { type: 'string', example: 'password123' },
        },
      },
      SetupRequest: {
        type: 'object',
        required: ['username', 'password', 'confirmPassword'],
        properties: {
          username: { type: 'string', example: 'admin' },
          password: { type: 'string', example: 'password123' },
          confirmPassword: { type: 'string', example: 'password123' },
        },
      },
      AuthResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean' },
          message: { type: 'string' },
          data: {
            type: 'object',
            properties: {
              user: { $ref: '#/components/schemas/User' },
              token: { type: 'string' },
              expiresIn: { type: 'string' },
            },
          },
        },
      },
      ErrorResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: false },
          message: { type: 'string' },
          timestamp: { type: 'string', format: 'date-time' },
        },
      },
    },
  },
  paths: {
    '/auth/check-setup': {
      get: {
        tags: ['Auth'],
        summary: '초기 설정 필요 여부 확인',
        description: 'Admin 계정 존재 여부를 확인합니다.',
        responses: {
          200: {
            description: '성공',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    success: { type: 'boolean' },
                    data: {
                      type: 'object',
                      properties: {
                        setupRequired: { type: 'boolean' },
                        message: { type: 'string' },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/auth/setup': {
      post: {
        tags: ['Auth'],
        summary: 'Admin 계정 생성',
        description: '최초 접속 시 Admin 계정을 생성합니다.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/SetupRequest' },
            },
          },
        },
        responses: {
          201: {
            description: 'Admin 계정 생성 성공',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/AuthResponse' },
              },
            },
          },
          400: {
            description: '잘못된 요청',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
              },
            },
          },
          409: {
            description: 'Admin 계정이 이미 존재함',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
              },
            },
          },
        },
      },
    },
    '/auth/login': {
      post: {
        tags: ['Auth'],
        summary: '로그인',
        description: '사용자명과 비밀번호로 로그인합니다.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/LoginRequest' },
            },
          },
        },
        responses: {
          200: {
            description: '로그인 성공',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/AuthResponse' },
              },
            },
          },
          401: {
            description: '인증 실패',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
              },
            },
          },
        },
      },
    },
    '/auth/me': {
      get: {
        tags: ['Auth'],
        summary: '현재 사용자 정보',
        description: '현재 로그인된 사용자의 정보를 조회합니다.',
        security: [{ bearerAuth: [] }],
        responses: {
          200: {
            description: '성공',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    success: { type: 'boolean' },
                    data: {
                      type: 'object',
                      properties: {
                        user: { $ref: '#/components/schemas/User' },
                      },
                    },
                  },
                },
              },
            },
          },
          401: {
            description: '인증 필요',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
              },
            },
          },
        },
      },
    },
    '/auth/change-password': {
      post: {
        tags: ['Auth'],
        summary: '비밀번호 변경',
        description: '현재 비밀번호를 확인 후 새 비밀번호로 변경합니다.',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['currentPassword', 'newPassword', 'confirmNewPassword'],
                properties: {
                  currentPassword: { type: 'string' },
                  newPassword: { type: 'string' },
                  confirmNewPassword: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: '비밀번호 변경 성공',
          },
          400: {
            description: '잘못된 요청',
          },
          401: {
            description: '인증 필요',
          },
        },
      },
    },
  },
};

export default swaggerDocument;
