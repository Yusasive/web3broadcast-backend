import { ApiPropertyOptional } from "@nestjs/swagger";
import { IsObject, IsOptional } from "class-validator";

export class UpdateFooterConfigDto {
  @ApiPropertyOptional({
    type: Object,
    description:
      "Branding & Description settings (logoText, logoIconUrl, tagline, logoClickUrl, showVerifiedTrustBadge, showNewsletterBlock)",
  })
  @IsOptional()
  @IsObject()
  branding?: Record<string, unknown>;

  @ApiPropertyOptional({
    type: Object,
    description:
      "Navigation Columns settings (columnLayout: 2 | 3 | 4, columns: [{ id, title, icon, links: [{ id, label, href }] }])",
  })
  @IsOptional()
  @IsObject()
  navigation?: Record<string, unknown>;

  @ApiPropertyOptional({
    type: Object,
    description:
      "Newsletter Sign-up settings (showNewsletterBlock, heading, subText, buttonLabel, inputPlaceholder, requireGdprConsent, doubleOptInConfirmation)",
  })
  @IsOptional()
  @IsObject()
  newsletter?: Record<string, unknown>;

  @ApiPropertyOptional({
    type: Object,
    description:
      "Appearance & Styling settings (backgroundColor, topGradientAccentBar, columnDividerLines, hoverUnderlineOnLinks, footerPadding, fontSizeScale)",
  })
  @IsOptional()
  @IsObject()
  appearance?: Record<string, unknown>;

  @ApiPropertyOptional({
    type: Object,
    description:
      "Bottom Bar & Legal Links settings (copyrightText, autoUpdateCopyrightYear, legalLinks, platformStatusIndicator, statusBadgeText, cookiePreferencesLink)",
  })
  @IsOptional()
  @IsObject()
  bottomBar?: Record<string, unknown>;

  @ApiPropertyOptional({
    type: Object,
    description:
      "SEO & Structured Data settings (organizationSchemaMarkup, breadcrumbSchema, nofollowLegalLinks, xmlSitemapAutoGeneration, footerAriaLabel)",
  })
  @IsOptional()
  @IsObject()
  seo?: Record<string, unknown>;
}
