package commonTasks.dto;

import java.util.ArrayList;
import java.util.List;

/**
 * Aperçu du ticket Z (28/12) : deux caissiers cote a cote sur toute la largeur. Une ligne de l'etat porte la ligne i du
 * caissier de gauche et la ligne i de celui de droite ; le plus court laisse sa case vide.
 */
public class PaireTicketZDTO {

    private final Integer rang;
    private final LigneTicketZDTO gauche;
    private final LigneTicketZDTO droite;
    private final String operateur;
    private final String operateurDroite;

    private PaireTicketZDTO(int rang, String operateur, String operateurDroite, LigneTicketZDTO gauche,
            LigneTicketZDTO droite) {
        this.rang = rang;
        this.operateur = operateur;
        this.operateurDroite = operateurDroite;
        this.gauche = gauche;
        this.droite = droite;
    }

    /** Une liste de lignes par caissier, dans l'ordre de l'ecran : 1 et 2 sur le premier rang, 3 et 4 sur le second. */
    public static List<PaireTicketZDTO> deuxParRang(List<List<LigneTicketZDTO>> caissiers) {
        List<List<LigneTicketZDTO>> cartes = new ArrayList<>(caissiers);
        cartes.removeIf(List::isEmpty);
        List<PaireTicketZDTO> r = new ArrayList<>();
        for (int c = 0; c < cartes.size(); c += 2) {
            List<LigneTicketZDTO> g = cartes.get(c);
            List<LigneTicketZDTO> d = c + 1 < cartes.size() ? cartes.get(c + 1) : new ArrayList<>();
            for (int i = 0; i < Math.max(g.size(), d.size()); i++) {
                r.add(new PaireTicketZDTO(c / 2, g.get(0).getOperateur(), d.isEmpty() ? null : d.get(0).getOperateur(),
                        i < g.size() ? g.get(i) : null, i < d.size() ? d.get(i) : null));
            }
        }
        return r;
    }

    public Integer getRang() {
        return rang;
    }

    public String getOperateur() {
        return operateur;
    }

    public String getOperateurDroite() {
        return operateurDroite;
    }

    public LigneTicketZDTO getGauche() {
        return gauche;
    }

    public LigneTicketZDTO getDroite() {
        return droite;
    }
}
