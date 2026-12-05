import { Body, Controller, Delete, Get, HttpCode, Param, Post, Req, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { z } from 'zod';
import type { Actor } from '../../common/context/request-context';
import { ApiZodBody } from '../../common/http/openapi';
import { LIMITS, RateLimit } from '../../common/http/rate-limit';
import { CurrentActor, Public } from '../../common/security/decorators';
import { UuidPipe, zToken, ZodPipe } from '../../common/validation/zod.pipe';
import {
  ActivationBody,
  EmailBody,
  LoginBody,
  PasswordChangeBody,
  PasswordResetConfirmBody,
  TokenBody,
} from './auth.dto';
import { AuthService } from './auth.service';
import { SessionService } from './session.service';

const GENERIC_EMAIL_SENT = { message: 'If this email is eligible, we have sent a link to continue.' };

/** PRD §7.1 Auth and sessions (P0). */
@ApiTags('Auth')
@Controller()
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
  ) {}

  @Public()
  @RateLimit(LIMITS.login)
  @ApiOperation({ summary: 'Sign in', description: 'Returns an access token and sets the HttpOnly refresh cookie. 401 INVALID_CREDENTIALS; 423 ACCOUNT_LOCKED after 5 failures (15 min).' })
  @ApiZodBody(LoginBody)
  @Post('auth/login')
  @HttpCode(200)
  login(@Body(new ZodPipe(LoginBody)) body: z.output<typeof LoginBody>, @Res({ passthrough: true }) res: Response) {
    return this.auth.login(body.email, body.password, res);
  }

  @Public()
  @ApiOperation({ summary: 'Rotate the refresh cookie', description: 'Uses the refresh cookie (no body). Reusing an old refresh token revokes the session (401 REFRESH_TOKEN_REUSED).' })
  @Post('auth/refresh')
  @HttpCode(200)
  refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.sessions.refresh(req, res);
  }

  @ApiOperation({ summary: 'Sign out this session' })
  @Post('auth/logout')
  @HttpCode(204)
  async logout(@CurrentActor() actor: Actor, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.auth.logout(actor, res);
  }

  @ApiOperation({ summary: 'Sign out every session' })
  @Post('auth/logout-all')
  @HttpCode(204)
  async logoutAll(@CurrentActor() actor: Actor, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.auth.logoutAll(actor, res);
  }

  @ApiOperation({ summary: 'My signed-in sessions (P1)' })
  @Get('auth/sessions')
  listSessions(@CurrentActor() actor: Actor) {
    return this.auth.listSessions(actor);
  }

  @ApiOperation({ summary: 'Sign out one session (P1)' })
  @Delete('auth/sessions/:sessionId')
  @HttpCode(204)
  async revokeSession(@CurrentActor() actor: Actor, @Param('sessionId', UuidPipe) sessionId: string, @Res({ passthrough: true }) res: Response) {
    await this.auth.revokeSession(actor, sessionId, res);
  }

  @ApiOperation({ summary: 'Current user' })
  @Get('auth/me')
  me(@CurrentActor() actor: Actor) {
    return this.auth.me(actor);
  }

  @Public()
  @RateLimit(LIMITS.signupPerIp, LIMITS.signupPerEmail)
  @ApiOperation({ summary: 'Request a password-reset email', description: 'Always 202 with the same message, whether or not the email exists.' })
  @ApiZodBody(EmailBody)
  @Post('auth/password-reset/request')
  @HttpCode(202)
  async requestPasswordReset(@Body(new ZodPipe(EmailBody)) body: z.output<typeof EmailBody>) {
    await this.auth.requestPasswordReset(body.email);
    return GENERIC_EMAIL_SENT;
  }

  @Public()
  @ApiOperation({ summary: 'Set a new password with a reset token', description: 'Signs out all sessions. 410 LINK_EXPIRED for used or expired tokens.' })
  @ApiZodBody(PasswordResetConfirmBody)
  @Post('auth/password-reset/confirm')
  @HttpCode(204)
  async confirmPasswordReset(@Body(new ZodPipe(PasswordResetConfirmBody)) body: z.output<typeof PasswordResetConfirmBody>) {
    await this.auth.confirmPasswordReset(body.token, body.newPassword);
  }

  @ApiOperation({ summary: 'Change password', description: 'Keeps this session and signs out all others.' })
  @ApiZodBody(PasswordChangeBody)
  @Post('auth/password/change')
  @HttpCode(204)
  async changePassword(
    @CurrentActor() actor: Actor,
    @Body(new ZodPipe(PasswordChangeBody)) body: z.output<typeof PasswordChangeBody>,
  ) {
    await this.auth.changePassword(actor, body.currentPassword, body.newPassword);
  }

  @Public()
  @ApiOperation({ summary: 'Confirm email verification' })
  @ApiZodBody(TokenBody)
  @Post('auth/email-verification/confirm')
  @HttpCode(200)
  confirmEmailVerification(@Body(new ZodPipe(TokenBody)) body: z.output<typeof TokenBody>) {
    return this.auth.confirmEmailVerification(body.token);
  }

  @Public()
  @RateLimit(LIMITS.signupPerIp, LIMITS.signupPerEmail)
  @ApiOperation({ summary: 'Resend the verification email', description: 'Always 202 with the same message.' })
  @ApiZodBody(EmailBody)
  @Post('auth/email-verification/resend')
  @HttpCode(202)
  async resendEmailVerification(@Body(new ZodPipe(EmailBody)) body: z.output<typeof EmailBody>) {
    await this.auth.resendEmailVerification(body.email);
    return GENERIC_EMAIL_SENT;
  }

  @Public()
  @ApiOperation({ summary: 'Describe an activation link', description: 'Shows whose account the link activates, before a password is set.' })
  @Get('account-activations/:token')
  describeActivation(@Param('token', new ZodPipe(zToken)) token: string) {
    return this.auth.describeActivation(token);
  }

  @Public()
  @ApiOperation({ summary: 'Activate an account', description: 'Sets the password, signs in and returns an access token.' })
  @ApiZodBody(ActivationBody)
  @Post('account-activations/:token')
  @HttpCode(200)
  activate(
    @Param('token', new ZodPipe(zToken)) token: string,
    @Body(new ZodPipe(ActivationBody)) body: z.output<typeof ActivationBody>,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.auth.activateAccount(token, body.password, res);
  }
}
