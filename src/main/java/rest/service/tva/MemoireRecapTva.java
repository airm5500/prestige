package rest.service.tva;

import java.io.Serializable;
import java.util.Objects;

/**
 * Dernier recap calcule pour l'ecran, garde dans la session de l'utilisateur (demande du 26/12) : l'edition le reprend
 * au lieu de recalculer douze mois, et le PDF montre les chiffres affiches. Il ne sert que pour la meme annee, le meme
 * emplacement et le meme utilisateur, et {@value #DUREE_MS} ms au plus.
 */
public final class MemoireRecapTva implements Serializable {

    private static final long serialVersionUID = 1L;
    public static final String CLE = "recap-tva-affiche";
    static final long DUREE_MS = 10 * 60 * 1000L;

    private final RecapTva recap;
    private final String emplacementId;
    private final String utilisateurId;
    private final long calculeA;

    public MemoireRecapTva(RecapTva recap, String emplacementId, String utilisateurId, long maintenant) {
        this.recap = recap;
        this.emplacementId = emplacementId;
        this.utilisateurId = utilisateurId;
        this.calculeA = maintenant;
    }

    /** Le recap garde s'il repond a cette demande, sinon null (il faut calculer). */
    public static RecapTva relire(Object garde, int annee, String emplacementId, String utilisateurId,
            long maintenant) {
        if (!(garde instanceof MemoireRecapTva)) {
            return null;
        }
        MemoireRecapTva m = (MemoireRecapTva) garde;
        long age = maintenant - m.calculeA;
        return m.recap.getAnnee() == annee && Objects.equals(m.emplacementId, emplacementId)
                && Objects.equals(m.utilisateurId, utilisateurId) && age >= 0 && age <= DUREE_MS ? m.recap : null;
    }
}
