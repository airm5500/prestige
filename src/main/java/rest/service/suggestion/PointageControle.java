package rest.service.suggestion;

import java.util.Collection;

/**
 * Plan du 03/12, point 2 : contrôle d'une suggestion traitée par pointage.
 *
 * <p>
 * Par produit : quantité sortie, stock théorique de la destination (stock Prestige au moment du contrôle, affiché pour
 * information) et stock réel compté. Le rapport s'appuie sur le stock réel : écart = réel − théorique. Un écart reste
 * au rapport, le stock n'est pas ajusté.
 */
public final class PointageControle {

    /** Borne de saisie du stock réel (même ordre de grandeur que les quantités d'inventaire). */
    public static final int REEL_MAX = 999999;

    private PointageControle() {
    }

    /** Une ligne pointée. */
    public static final class Ligne {
        public final int sorti;
        public final int theorique;
        public final int reel;

        public Ligne(int sorti, int theorique, int reel) {
            this.sorti = sorti;
            this.theorique = theorique;
            this.reel = reel;
        }

        public int ecart() {
            return reel - theorique;
        }

        public String verdict() {
            return ecart() == 0 ? "Conforme" : "Écart";
        }
    }

    /** Totaux du rapport. */
    public static final class Bilan {
        public int lignes;
        public int conformes;
        public int ecarts;
        public long totalSorti;
        public long totalTheorique;
        public long totalReel;
        public long totalEcart;
    }

    /** Motif du refus d'un stock réel saisi, ou null s'il est recevable. */
    public static String refusSaisie(Integer reel) {
        if (reel == null) {
            return "Stock réel non saisi.";
        }
        if (reel < 0) {
            return "Le stock réel ne peut pas être négatif.";
        }
        if (reel > REEL_MAX) {
            return "Stock réel démesuré (" + reel + ").";
        }
        return null;
    }

    /** Totaux d'un pointage. */
    public static Bilan bilan(Collection<Ligne> lignes) {
        Bilan b = new Bilan();
        if (lignes == null) {
            return b;
        }
        for (Ligne l : lignes) {
            b.lignes++;
            if (l.ecart() == 0) {
                b.conformes++;
            } else {
                b.ecarts++;
            }
            b.totalSorti += l.sorti;
            b.totalTheorique += l.theorique;
            b.totalReel += l.reel;
        }
        b.totalEcart = b.totalReel - b.totalTheorique;
        return b;
    }
}
