package rest.service.impl.details;

import java.math.BigDecimal;
import org.json.JSONObject;
import rest.service.impl.details.ControleLigneDetail.Boite;
import rest.service.impl.details.ControleLigneDetail.Demande;
import rest.service.impl.details.ControleLigneDetail.Etat;
import rest.service.impl.details.ControleLigneDetail.Resultat;

/**
 * Gestion des details, lot 2 : une ligne du panier du createur massif, de la demande a son issue (controle, creation,
 * refus ou echec). Meme forme pour la reponse de l'API et pour l'historique relu en base.
 */
public final class LigneLotDetail {

    public final int rang;
    public final Demande demande;
    public final Boite boite;
    public final Resultat controle;
    /** Etat final : celui du controle, ou CREE / NON_CREE / ECHEC apres la tentative d'ecriture. */
    public Etat etat;
    public String message;
    public String detailId;

    public LigneLotDetail(int rang, Demande demande, Boite boite, Resultat controle) {
        this.rang = rang;
        this.demande = demande;
        this.boite = boite;
        this.controle = controle;
        this.etat = controle.etat;
        this.message = controle.message;
    }

    public boolean prete() {
        return controle.etat == Etat.PRET;
    }

    public JSONObject json() {
        JSONObject j = new JSONObject().put("rang", rang).put("boiteId", demande.boiteId).put("etat", etat.name())
                .put("libelle", etat.libelle).put("message", message == null ? "" : message)
                .put("contenance", nul(demande.contenance)).put("prixSaisi", demande.prixVente != null)
                .put("seuilDemande", nul(demande.seuil));
        if (boite != null) {
            j.put("cipBoite", nul(boite.cip)).put("nomBoite", nul(boite.nom)).put("pafBoite", nul(boite.paf))
                    .put("prixBoite", nul(boite.prix)).put("cipDetail", nul(boite.cipDetail()))
                    .put("nomDetail", boite.nomDetail());
        }
        j.put("pafDetail", nul(controle.pafDetail)).put("prixTheorique", nul(controle.prixTheorique))
                .put("prixPropose", nul(controle.prixPropose)).put("prixFinal", nul(controle.prixFinal))
                .put("seuil", controle.prixFinal == null ? JSONObject.NULL : controle.seuil)
                .put("alerteMultipleDeCinq", controle.alerteMultipleDeCinq).put("detailId", nul(detailId));
        return j;
    }

    private static Object nul(Object o) {
        if (o instanceof BigDecimal) {
            return ((BigDecimal) o).toPlainString();
        }
        return o == null ? JSONObject.NULL : o;
    }
}
