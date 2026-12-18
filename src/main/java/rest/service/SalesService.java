/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest.service;

import commonTasks.dto.ClotureVenteParams;
import commonTasks.dto.MedecinDTO;
import commonTasks.dto.QueryDTO;
import commonTasks.dto.SalesParams;
import dal.TPreenregistrement;
import dal.TUser;

import org.json.JSONException;
import org.json.JSONObject;
import rest.service.dto.UpdateVenteParamDTO;

/**
 * @author Kobena
 */
public interface SalesService {

    JSONObject annulerVente(TUser ooTUser, String id);

    /** Plan du 17/12, point 10 : parametre KEY_ANNULER_VENTE_LIEE a 1. */
    default boolean annulationVenteLieeActive() {
        return false;
    }

    /** Plan du 17/12, point 10 : {proposer, venteLieeId, venteLieeRef} pour le menu d'annulation. */
    default JSONObject venteLieeAAnnuler(String id) {
        return new JSONObject().put("success", true).put("proposer", false);
    }

    /** Plan du 17/12, point 10 : annule la vente et sa vente liee, tout ou rien. */
    default JSONObject annulerVenteEtLiee(TUser ooTUser, String id) {
        return new JSONObject().put("success", false).put("msg", "Non disponible");
    }

    /** Annulation d'une vente d'un jour passe, datee du jour de la vente (demande du 16/12). */
    default JSONObject annulerVenteDatee(TUser ooTUser, String id, String motif) {
        return new JSONObject().put("success", false).put("msg", "Annulation à la date de la vente indisponible.");
    }

    /** Recul maximal (jours) de l'annulation datee. */
    default int reculAnnulationDatee() {
        return 0;
    }

    /** Traces des annulations datees saisies entre deux jours (inclus). */
    default org.json.JSONArray tracesAnnulationDatee(java.time.LocalDate debut, java.time.LocalDate fin) {
        return new org.json.JSONArray();
    }

    JSONObject createPreVente(SalesParams salesParams);

    JSONObject createPreVenteVo(SalesParams salesParams);

    JSONObject transformerVente(SalesParams salesParams);

    JSONObject addPreenregistrementItem(SalesParams params);

    JSONObject updateTPreenregistrementDetail(SalesParams params);

    /**
     * Cas 1 du 03/11/2026 : coche ou decoche la ligne « C » (au comptant) d'une vente assurance. Refus si le parametre
     * KEY_LIGNE_COMPTANT_VO est a 0 (cle « http » = 403), si la vente n'est pas une assurance, si elle est close ou si
     * la ligne porte une promotion.
     */
    JSONObject marquerLigneComptant(String itemId, boolean comptant);

    JSONObject controleDetailVente(String venteId) throws JSONException;

    JSONObject stockVendableProduit(String produitId) throws JSONException;

    /**
     * Meme lecture, mais dans un depot d'extension : l'ecran de vente en depot doit voir le stock du depot. Un depot
     * vide ou invalide ramene a la lecture de l'officine.
     */
    JSONObject stockVendableProduit(String produitId, String depotId) throws JSONException;

    TPreenregistrement removePreenregistrementDetail(String itemId);

    /**
     * Motif de refus du retrait d'un produit (vente deja cloturee, ligne disparue), null si le retrait est possible.
     */
    String controleRetraitLigne(String itemId);

    /**
     * Motif de refus quand la vente visee n'est plus modifiable (identifiant absent, vente disparue ou deja cloturee),
     * null quand le traitement peut se poursuivre.
     */
    String controleVenteModifiable(String venteId);

    /** Demande 64 : vente modifiable et sans paiement mobile money recu ou en cours (motif, ou null). */
    String controleModificationPanier(String venteId);

    /** Demande 64 : motif si la vente comptant ne pourrait pas etre cloturee par ce compte (caisse, lignes, stock). */
    String controleClotureComptantPossible(TUser user, String venteId);

    /** Motif de refus de l'ajout d'un produit a une vente (vente, produit, quantite), null si l'ajout est possible. */
    String controleAjoutProduit(SalesParams params);

    /**
     * Motif de refus du calcul du net a payer d'une vente tiers payant (vente non modifiable, client detache, aucun
     * tiers payant retenu), null quand le calcul peut se faire.
     */
    String controleCalculNetAssurance(SalesParams params);

    JSONObject updateayantdroit(SalesParams params);

    JSONObject updateclient(SalesParams params) throws JSONException;

    JSONObject updateVenteClotureComptant(ClotureVenteParams clotureVenteParams);

    JSONObject updateVenteClotureAssurance(ClotureVenteParams clotureVenteParams);

    /**
     * Etat d'une vente : est-elle encaissee ?
     *
     * <p>
     * Sert au poste qui n'a pas recu la reponse de sa cloture - reseau coupe, delai depasse - et qui doit savoir s'il
     * doit proposer le ticket ou proposer de recommencer. La lecture est SCALAIRE et sans verrou : elle doit repondre
     * meme quand le serveur est deja charge, c'est justement dans ce cas qu'on l'interroge.
     *
     * @param venteId
     *            identifiant de la vente
     */
    JSONObject statutVente(String venteId);

    /**
     * Verrou de rappel d'une vente en attente (lot 3) : marque la vente comme rappelee par la caisse donnee. Refuse si
     * une autre caisse la detient (verrou non expire) ou si la vente est deja cloturee.
     */
    JSONObject rappelerVenteEnAttente(String venteId, dal.TUser tu);

    /** Libere le verrou de rappel si la caisse donnee le detient (ou s'il est deja vide). */
    JSONObject libererRappelVente(String venteId, dal.TUser tu);

    JSONObject clotureravoir(String id, TUser tUser);

    JSONObject closeventeBon(String id);

    JSONObject removetierspayant(SalesParams params);

    JSONObject shownetpayVno(SalesParams params) throws JSONException;

    JSONObject shownetpayVno(TPreenregistrement p) throws JSONException;

    JSONObject addRemise(SalesParams params);

    JSONObject faireDevis(SalesParams params) throws JSONException;

    JSONObject produits(QueryDTO params, boolean all) throws JSONException;

    JSONObject detailsVente(QueryDTO params, boolean all) throws JSONException;

    JSONObject addtierspayant(String venteId, SalesParams params);

    JSONObject removetierspayant(String comptClientTpId, String venteId);

    Integer nbreProduitsByVente(String venteId);

    /** Nombre d'unites de la vente (somme des quantites des lignes) ; retours du 12/09. */
    long quantiteProduitsByVente(String venteId);

    JSONObject updatRemiseVenteDepot(String venteId, int valueRemise) throws JSONException;

    JSONObject clotureVenteDepot(ClotureVenteParams clotureVenteParams) throws JSONException;

    JSONObject clotureVenteDepotAgree(ClotureVenteParams clotureVenteParams) throws JSONException;

    JSONObject shownetpaydepotAgree(SalesParams params) throws JSONException;

    JSONObject shownetpaydepotAgree(TPreenregistrement p) throws JSONException;

    boolean checkCaisse(TUser ooTUser);

    JSONObject produits(String produitId) throws JSONException;

    /** Fiche produit lue dans un depot d'extension (stock du depot). Depot vide ou invalide : lecture d'officine. */
    JSONObject produits(String produitId, String depotId) throws JSONException;

    JSONObject findOneproduit(String produitId, String emplacementId) throws JSONException;

    JSONObject removeClientToVente(String venteId) throws JSONException;

    JSONObject modifiertypevente(String venteId, ClotureVenteParams params) throws JSONException;

    JSONObject mettreAjourDonneesClientVenteExistante(String venteId, SalesParams params) throws JSONException;

    JSONObject modificationVenteCloturee(String venteId);

    JSONObject supprimerCopieVente(String venteId) throws JSONException;

    JSONObject modificationVentetierpayantprincipal(String venteId, ClotureVenteParams params) throws JSONException;

    JSONObject updateMedecin(String idVente, MedecinDTO medecinDTO) throws JSONException;

    JSONObject updateMedecin(String idVente, String medecinId) throws JSONException;

    boolean checkParameterByKey(String key);

    JSONObject updateClientOrTierpayant(SalesParams salesParams) throws JSONException;

    JSONObject findVenteForUpdationg(String venteId) throws JSONException;

    void annulerVenteAnterieur(TUser ooTUser, TPreenregistrement tp);

    JSONObject closePreventeVente(TUser ooTUser, String id);

    /** Motif du refus de modifier cette vente terminee (vente facturee, differe regle...) ; null : modifiable. */
    String refusModificationVente(String venteId);

    /** Demande du 28/10 (point 8) : numero de bon libre pour ce tiers payant (AAMMJJ + 4 chiffres). */
    String genererNumeroBon(String tiersPayantId);

    JSONObject clonerDevis(TUser ooTUser, String devisId) throws JSONException;

    void updateVenteDate(UpdateVenteParamDTO param);

    JSONObject computeVONet(SalesParams params);

    void updateVNOClient(String venteId, String clientId);

    /**
     * Vente par kit : pose la part d'un kit pour un produit (0 : retiree) dans la ligne unique du produit ; prix de la
     * fiche, sans promotion ; stock controle sur toute la ligne. Motif du refus, ou null.
     */
    String ecrireKit(String venteId, String kitVenteId, String produitId, int qteKit);

    /** Vente par kit : la vente vient d'etre creee par le scan d'un kit, la part de sa ligne est notee. */
    void rattacherPremiereLigneAuKit(String venteId, String kitVenteId, String produitId, int qteKit);
}
