import { describe, expect, it } from 'vitest';
import {
  CHRISTMAS_CATEGORY,
  CHRISTMAS_WISHES,
  POST_TEMPLATES,
  findTemplate,
  getTemplateAnimationClass,
  getVisiblePostTemplates,
  getVisibleTemplateCategories,
  isChristmasSeason,
} from './postTemplates';

describe('Christmas seasonal post templates & wishes', () => {
  it('detects Christmas season throughout December and shifts out automatically after', () => {
    expect(isChristmasSeason(new Date('2026-12-01T00:00:00Z'))).toBe(true);
    expect(isChristmasSeason(new Date('2026-12-07T12:00:00Z'))).toBe(true);
    expect(isChristmasSeason(new Date('2026-12-25T10:00:00Z'))).toBe(true);
    expect(isChristmasSeason(new Date('2026-12-31T23:59:59'))).toBe(true);

    expect(isChristmasSeason(new Date('2027-01-01T00:00:00'))).toBe(false);
    expect(isChristmasSeason(new Date('2026-11-30T12:00:00'))).toBe(false);
    expect(isChristmasSeason(new Date('2026-07-15T12:00:00'))).toBe(false);
  });

  it('includes animated Christmas templates in the composer during Christmas and hides them afterward', () => {
    const decDate = new Date('2026-12-20T12:00:00Z');
    const janDate = new Date('2027-01-02T12:00:00Z');

    const decCategories = getVisibleTemplateCategories(decDate);
    const janCategories = getVisibleTemplateCategories(janDate);

    expect(decCategories[0]).toBe(CHRISTMAS_CATEGORY);
    expect(janCategories).not.toContain(CHRISTMAS_CATEGORY);

    const decTemplates = getVisiblePostTemplates(decDate);
    const janTemplates = getVisiblePostTemplates(janDate);

    const xmasDec = decTemplates.filter((t) => t.seasonal === 'christmas');
    const xmasJan = janTemplates.filter((t) => t.seasonal === 'christmas');

    expect(xmasDec.length).toBeGreaterThanOrEqual(6);
    expect(xmasJan.length).toBe(0);

    for (const tpl of xmasDec) {
      expect(tpl.isAnimated).toBe(true);
      expect(getTemplateAnimationClass(tpl)).toContain('animated-post-bg');
      expect(getTemplateAnimationClass(tpl).length).toBeGreaterThan('animated-post-bg'.length);
    }
  });

  it('continues resolving existing Christmas post templates after Christmas ends', () => {
    const xmasTemplates = POST_TEMPLATES.filter((t) => t.seasonal === 'christmas');
    expect(xmasTemplates.length).toBeGreaterThan(0);

    for (const tpl of xmasTemplates) {
      expect(findTemplate(tpl.id)?.id).toBe(tpl.id);
    }
  });

  it('provides curated Christmas wishes paired with valid animated Christmas templates', () => {
    expect(CHRISTMAS_WISHES.length).toBeGreaterThanOrEqual(5);
    for (const wish of CHRISTMAS_WISHES) {
      expect(wish.label.trim().length).toBeGreaterThan(0);
      expect(wish.text.trim().length).toBeGreaterThan(10);
      const suggested = findTemplate(wish.suggestedTemplateId);
      expect(suggested).not.toBeNull();
      expect(suggested?.seasonal).toBe('christmas');
      expect(suggested?.isAnimated).toBe(true);
    }
  });
});
