/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest.service;

import commonTasks.dto.Params;
import dal.TFamille;
import dal.TGrossiste;
import dal.TOrder;
import dal.TOrderDetail;
import dal.TUser;
import javax.ejb.Local;
import javax.servlet.http.Part;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.dto.ReconcilierLigneDTO;

/**
 *
 * @author DICI
 */
@Local
public interface CommandeService {

    JSONObject cloturerBonLivraison(String id) throws JSONException;

    /**
     * Decision 12 du pharmacien : avecEcart = « valider avec ecart » demande par l'application ; la validation est
     * refusee tant que des lignes ne sont pas saisies, produits manquants nommes.
     */
    JSONObject cloturerBonLivraison(String id, boolean avecEcart) throws JSONException;

    /**
     * Demande 59 : {@code modeRecu} = n'entrer que le reçu (somme des lots), les manquants vont aux ecarts ; reponse
     * {success, msg, mode, ecarts:[{detailId, cip, nom, commande, recu, ug, manquant}], totalManquant}.
     */
    JSONObject cloturerBonLivraison(String id, boolean avecEcart, boolean modeRecu) throws JSONException;

    /** Retours du 22/11 (lot 10, point 3) : messages d'avoir prepares, envoyes depuis la fenetre des avoirs. */
    JSONObject cloturerBonLivraison(String id, boolean avecEcart, boolean modeRecu, boolean differerAvoirs)
            throws JSONException;

    /** Vrai si l'utilisateur connecte detient le privilege 'Autorisation entrée en stock'. */
    boolean hasEntreeStockPrivilege();

    void closureOrder(TOrder order);

    JSONObject cloturerInvetaire(String inventaireId) throws JSONException;

    String generateCIP(String cip);

    JSONObject createProduct(Params params) throws JSONException;

    default int calculPrixMoyenPondereReception(int ancienStock, int ancienPrixAchat, int nouveauStock,
            int nouveauPrixAchat) {
        return ((ancienStock * ancienPrixAchat) + (nouveauStock * nouveauPrixAchat)) / (ancienStock + nouveauStock);
    }

    String genererReferenceCommande();

    TFamille findByCipOrEan(String searchValue, TGrossiste grossiste);

    TOrderDetail findByProductAndOrder(TOrder order, TFamille famille);

    void updateOrderItemQtyFromResponse(TOrderDetail item, int qty, TGrossiste grossiste);

    void addRuptureHistory(TOrderDetail item, TGrossiste grossiste);

    JSONObject verificationCommande(Part part, String orderId, TUser user);

    public byte[] buildCommandeDetailsExcel(TUser tu, String orderId);

    JSONObject addLigneReconciliee(ReconcilierLigneDTO dto);

    /** Demande du 16/12 : choix du produit d'une ligne de BL aux codes contradictoires (par sa trace d'import). */
    JSONObject choisirLigneAVerifier(String orderId, long traceId, String familleId, String utilisateur);

    /** Demande du 16/12 (suivi, point 2) : association sure d'une ligne non reconnue (par sa trace d'import). */
    JSONObject associerLigne(String orderId, long traceId, String familleId, String field, int qty, int prixAchat,
            int ug, String utilisateur);

    /** Demande du 16/12 (suivi, point 2) : « Defaire » une association, tant que le BL n'est pas cree. */
    JSONObject defaireLigne(String orderId, long traceId, String versionAffichee, String utilisateur);

    /**
     * Reconciliation BL : produits du depot de l'operateur dont le CIP, le nom, l'EAN ou le code article commence par
     * la saisie ; {@code desactives} : aussi les produits desactives (marques). 50 au plus.
     */
    JSONObject produitsReconciliation(String query, boolean desactives, String emplacementId);

}
