/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest.service;

import commonTasks.dto.ArticleDTO;
import commonTasks.dto.EntreeStockDetailFiltre;
import commonTasks.dto.GenererFactureDTO;
import commonTasks.dto.Params;
import commonTasks.dto.RuptureDTO;
import commonTasks.dto.RuptureDetailDTO;
import dal.Rupture;
import dal.RuptureDetail;
import dal.TBonLivraisonDetail;
import dal.TFamille;
import dal.TFamilleGrossiste;
import dal.TGrossiste;
import dal.TOrder;
import dal.TOrderDetail;
import dal.TUser;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Set;
import javax.ejb.Local;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.dto.*;

/**
 *
 * @author DICI
 */
@Local
public interface OrderService {

    List<RuptureDetail> ruptureDetaisDtoByRupture(String idRupture);

    JSONObject creerBonLivraison(Params params) throws JSONException;

    /**
     * Demande du 24/12 : creation en lot ; {@code fraisPlusTard} : frais d'expedition absents du fichier, demandes a
     * l'entree en stock au lieu de refuser la creation. Jamais lu dans une requete.
     */
    JSONObject creerBonLivraison(Params params, boolean fraisPlusTard) throws JSONException;

    /** Demande du 24/12 : {actif, frais} de la commande ({@code frais} null = non renseignes). */
    JSONObject fraisExpeditionCommande(String orderId) throws JSONException;

    /** Demande du 24/12 : {actif, ouvert, frais, ht, ttc} du bon ({@code frais} null = non renseignes). */
    JSONObject fraisExpeditionBon(String bonId) throws JSONException;

    /** Range les frais d'expedition saisis sur un bon pas encore entre en stock ; rend le HT et le TTC du bon. */
    JSONObject enregistrerFraisExpedition(String bonId, Integer frais, TUser user) throws JSONException;

    TOrder findByRef(String reference, String idCommande);

    List<TOrderDetail> findByOrderId(String idCommande);

    TOrderDetail findByCipAndOrderId(String codeCip, String idCommande);

    Rupture creerRupture(TOrder order);

    dal.RuptureDetail creerRuptureItem(Rupture rupture, TFamille famille, int qty);

    JSONObject removeRupture(String id);

    List<RuptureDTO> listeRuptures(LocalDate dtStart, LocalDate dtEnd, String query, String grossisteId, int start,
            int limit, boolean all);

    JSONObject listeRuptures(LocalDate dtStart, LocalDate dtEnd, String query, String grossisteId, int start, int limit)
            throws JSONException;

    List<RuptureDetailDTO> listeRuptures(LocalDate dtStart, LocalDate dtEnd, String query, String grossisteId,
            String emplacementId);

    int findProduitStock(String idProduit, String emplacementId);

    JSONObject creerRupture(GenererFactureDTO datas) throws JSONException;

    TFamilleGrossiste findOrCreateFamilleGrossiste(TFamille famille, TGrossiste grossiste);

    TFamilleGrossiste finFamilleGrossisteByIdFamilleAndIdGrossiste(String id, String grossisteId);

    TFamilleGrossiste finFamilleGrossisteByFamilleCipAndIdGrossiste(String id, String grossisteId);

    TOrder createOrder(TGrossiste grossiste, TUser u);

    RuptureDetail ruptureDetaisByRuptureAndProduitId(String idRupture, String produitCip);

    TOrderDetail modificationProduitCommandeEncours(ArticleDTO dto, TUser user);

    /** Plan du 12/11 : « Modifier Article » du detail d'un BL (prix de la ligne, montant du bon, fiche article). */
    org.json.JSONObject modifierPrixLigneBl(String detailId, rest.service.dto.PrixLigneBlDTO dto, TUser user);

    TFamilleGrossiste finFamilleGrossisteByByFamilleAndIdGrossiste(String idFamille, String grossisteId);

    TFamilleGrossiste findOrCreateFamilleGrossisteByFamilleAndGrossiste(TFamille famille, TGrossiste grossiste);

    TGrossiste findGrossiste(String id);

    JSONObject updateScheduled(String idProduit, boolean scheduled) throws JSONException;

    List<CommandeEncourDetailDTO> fetchOrderItems(CommandeFiltre filtre, String orderId, String query, int start,
            int limit, boolean all);

    JSONObject fetchOrderItems(CommandeFiltre filtre, String orderId, String query, int start, int limit);

    String modifierProduitPrixVenteCommandeEnCours(ArticleDTO dto, TUser user);

    JSONObject fetch(String query, Set<String> status, int start, int limit);

    /**
     * Retours du 10/10 : commandes d'un grossiste (fiche grossiste), memes champs que l'ancienne page JSP ; une ligne
     * incomplete (produit retire, prix ou quantite absents) ne fait plus echouer la liste.
     */
    JSONObject commandesDuGrossiste(String grossisteId, int start, int limit);

    void removeItem(String itemId);

    JSONObject getCommandeAmount(String commandeId);

    JSONObject addItem(OrderDetailDTO orderDetail, TUser user);

    Map<String, List<CommandeCsvDTO>> commandeEncoursCsv(String idCommande);

    void passerLaCommande(String orderId);

    void changerEnCommandeEnCours(String orderId);

    void transformSuggestionToOrder(String suggestionId, TUser user);

    /** Commande creee a partir de la suggestion, qui est conservee (plan d'octobre 1.5). Rend l'id de la commande. */
    String creerCommandeDepuisSuggestion(String suggestionId, TUser user);

    void removeOrder(String orderId);

    void mergeOrder(CommandeIdsDTO commandeIds);

    void changeGrossiste(String idCommande, String grossisteId);

    JSONObject getListBons(String statut, String search, int start, int limit, String dtStart, String dtEnd);

    void deleteBonLivraison(String id);

    JSONObject getListBonsDetails(String bonId, String search, int start, int limit, EntreeStockDetailFiltre filtre,
            Boolean checkDatePeremption, String sort, String dir);

    void removeLot(DeleteLot deleteLot);

    JSONObject addLot(AddLot lot);

    JSONObject addFreeQty(AddLot lot);

    JSONObject getListBonsDetailsByProduits(String produits, String search, String dtStart, String dtEnd, int start,
            int limit, String grossisteId);

    /**
     * Indicateurs d'aide a la decision pour un produit (mois courant) : frequence d'achat (nb BL distincts), quantite
     * totale entree, derniere entree (date + qte), stock reserve.
     */
    JSONObject produitReapproInfos(String produitId, String empl);

    List<TBonLivraisonDetail> getBonItems(String bonId);

    void addCheckedQuantity(AddCheckedQuantity addCheckedQuantity);

    void addBonItemCheckedQuantity(AddCheckedQuantity addCheckedQuantity);

    /** Retours du 10/10 (Q11) : enregistre aussi qui a controle la ligne et quand. */
    void addBonItemCheckedQuantity(AddCheckedQuantity addCheckedQuantity, String userId);

    JSONObject cloneCommande(String orderId, TUser user) throws JSONException;

    JSONObject cloneSuggestionOrder(String suggestionId, TUser user) throws JSONException;
}
