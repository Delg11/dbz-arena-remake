import type { Fighter, FighterControls } from "../entities/Fighter";
import type { Projectile } from "../entities/Projectile";
import type { InputReader } from "./Input";

export class AIController implements InputReader {
  private readonly held = new Set<string>();
  private readonly pressed = new Set<string>();
  private readonly difficulty: number;
  private decisionTimer = 0;
  private strafeSign = 1;
  private wantFly = false;
  private wantCharge = false;
  private wantGuard = false;

  constructor(difficulty = 1.0) {
    this.difficulty = difficulty;
  }

  update(
    dt: number,
    self: Fighter,
    opponent: Fighter,
    controls: FighterControls,
    projectiles: readonly Projectile[],
    inBeamClash: boolean
  ): void {
    this.held.clear();
    this.pressed.clear();

    if (self.isDead || opponent.isDead) return;

    if (inBeamClash) {
      if (Math.random() < 0.32 * this.difficulty) {
        this.pressed.add(controls.attack[0]);
      }
      return;
    }

    this.decisionTimer -= dt;
    if (this.decisionTimer <= 0) {
      this.decisionTimer = Math.max(0.08, (0.2 - 0.04 * this.difficulty) + Math.random() * 0.12);
      if (Math.random() < 0.25) this.strafeSign *= -1;
      this.wantCharge = self.ki < 35 && Math.random() < 0.72;
      this.wantFly =
        (opponent.elevation === 1 && self.ki > 25 && Math.random() < 0.7) ||
        (self.ki > 55 && Math.random() < 0.16);
      this.wantGuard = false;
    }

    if (!self.isSuperSaiyan && self.ki >= 100 && Math.random() < 0.08 * this.difficulty) {
      this.pressed.add(controls.transform[0]);
      return;
    }

    if (self.isGuiding) {
      if (opponent.x > self.x) this.held.add(controls.right[0]);
      return;
    }

    if (self.canUseUltimate && Math.random() < 0.015 * this.difficulty) {
      this.pressed.add(controls.ultimate[0]);
      return;
    }

    let threatened = false;
    for (const p of projectiles) {
      if (p.ownerId === self.id || !p.isHittable || p.elevation !== self.elevation) {
        continue;
      }
      const d = Math.hypot(p.x - self.x, p.y - self.y);
      if (d < 95) {
        threatened = true;
        break;
      }
    }

    if (threatened) {
      if (Math.random() < 0.18 * this.difficulty) {
        this.wantGuard = true;
      } else if (self.ki >= 20 && Math.random() < 0.08 * this.difficulty) {
        this.pressed.add(controls.teleport[0]);
        return;
      } else if (!self.isJumping && !self.isFlying && Math.random() < 0.1) {
        this.pressed.add(controls.jump[0]);
      }
    }

    if (this.wantGuard) {
      this.held.add(controls.guard[0]);
      return;
    }

    if (this.wantCharge && !threatened && self.ki < 95) {
      this.held.add(controls.charge[0]);
      return;
    }

    if (this.wantFly && self.ki > 15) {
      this.held.add(controls.fly[0]);
    }

    const dx = opponent.x - self.x;
    const dy = opponent.y - self.y;
    const dist = Math.hypot(dx, dy);

    if (dist > 220) {
      if (dx > 16) this.held.add(controls.right[0]);
      if (dx < -16) this.held.add(controls.left[0]);
      if (dy > 16) this.held.add(controls.down[0]);
      if (dy < -16) this.held.add(controls.up[0]);
    } else if (dist < 28 && self.elevation === opponent.elevation) {
      if (Math.random() < 0.14 * this.difficulty) {
        this.pressed.add(controls.attack[0]);
      }
    } else {
      const absX = Math.abs(dx);
      const absY = Math.abs(dy);
      const aligned =
        absX < 22 || absY < 22 || Math.abs(absX - absY) < 24;

      if (!aligned) {
        if (absX < absY) {
          this.held.add(dx > 0 ? controls.right[0] : controls.left[0]);
        } else {
          this.held.add(dy > 0 ? controls.down[0] : controls.up[0]);
        }
      } else if (threatened) {
        this.held.add(this.strafeSign > 0 ? controls.down[0] : controls.up[0]);
      }

      if (aligned && self.elevation === opponent.elevation) {
        if (self.ki >= 45 && dist < 420 && Math.random() < 0.025 * this.difficulty) {
          this.pressed.add(controls.special[0]);
        } else if (self.ki >= 12 && Math.random() < 0.06 * this.difficulty) {
          this.pressed.add(controls.attack[0]);
        }
      }
    }
  }

  isAnyDown(codes: readonly string[]): boolean {
    for (const c of codes) {
      if (this.held.has(c)) return true;
    }
    return false;
  }

  wasAnyPressed(codes: readonly string[]): boolean {
    for (const c of codes) {
      if (this.pressed.has(c)) return true;
    }
    return false;
  }
}
