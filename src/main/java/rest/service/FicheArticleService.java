/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest.service;

import commonTasks.dto.AddLot;
import commonTasks.dto.ArticleDTO;
import commonTasks.dto.VenteDetailsDTO;
import dal.TUser;
import enumeration.MargeEnum;
import java.io.IOException;
import java.util.Date;
import java.util.List;
import javax.ejb.Local;
import org.apache.commons.lang3.tuple.Pair;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.dto.UpdateProduit;

/**
 *
 * @author DICI
 */
@Local
public interface FicheArticleService {

    JSONObject produitPerimes(String query, int nbreMois, String dtStart, String dtEnd, String codeFamile,
            String codeRayon, String codeGrossiste, int start, int limit) throws JSONException;

    Pair<commonTasks.dto.LotDTO, List<commonTasks.dto.LotDTO>> produitPerimes(String query, int nbreMois,
            String dtStart, String dtEnd, String codeFamile, String codeRayon, String codeGrossiste, int start,
            int limit, boolean all);

    /**
     * Nombre de lots concernes uniquement (une seule requete COUNT) : utilise par le badge de la cloche de
     * notifications, qui n'a pas besoin de la liste ni du resume valorise.
     */
    long produitPerimesCount(String query, int nbreMois, String dtStart, String dtEnd, String codeFamile,
            String codeRayon, String codeGrossiste);

    /* Visualisation des perimes (peremptionquery) : exports et creation d'inventaire sur la liste filtree */
    byte[] exportPerimesCsv(String query, int nbreMois, String dtStart, String dtEnd, String codeFamile,
            String codeRayon, String codeGrossiste) throws java.io.IOException;

    byte[] exportPerimesExcel(String query, int nbreMois, String dtStart, String dtEnd, String codeFamile,
            String codeRayon, String codeGrossiste) throws java.io.IOException;

    java.util.Set<String> perimesProduitIds(String query, int nbreMois, String dtStart, String dtEnd, String codeFamile,
            String codeRayon, String codeGrossiste);

    JSONObject createInventairePerimes(String query, int nbreMois, String dtStart, String dtEnd, String codeFamile,
            String codeRayon, String codeGrossiste) throws JSONException;

    JSONObject modifierArticleDatePeremption(String lgFAMILLEID, String dtperemption) throws JSONException;

    /**
     * Corrige le code EAN d'un article, et de son deconditionne s'il en a un.
     *
     * <p>
     * Un produit et son detail designent la meme boite : ils portent le meme code, et la correction porte donc sur les
     * deux, quel que soit celui sur lequel on a clique. Si le code demande appartient deja a un AUTRE article, rien
     * n'est ecrit et le nom du porteur actuel est renvoye - deux articles au meme code EAN, c'est une douchette qui
     * n'en retrouve qu'un.
     *
     * @param lgFAMILLEID
     *            article sur lequel l'utilisateur a clique, produit ou deconditionne
     * @param codeEan
     *            code demande, tel que saisi
     */
    JSONObject modifierCodeEan(String lgFAMILLEID, String codeEan) throws JSONException;

    /**
     * Demande du 27/12 : taux de TVA de la fiche corrige depuis la saisie d'une commande, trace dans l'historique.
     *
     * @param affiche
     *            taux que l'ecran montrait, null si la fiche n'en avait pas ; different de celui de la fiche : refus
     * @param orderId
     *            commande en cours de saisie : le taux de son fichier importe est oublie pour ce produit
     */
    JSONObject corrigerTva(String lgFAMILLEID, String codeTvaId, Integer affiche, String orderId, TUser user)
            throws JSONException;

    /**
     * Demande du 28/12 : taux de TVA du BL importe mis sur les fiches qui en different (et sur leurs produits au detail
     * qui avaient le meme taux), avec leur trace dans l'historique. Dans la transaction de la creation du BL.
     *
     * @param taux
     *            taux du fichier par produit a corriger
     * @param duFichier
     *            produits dont le fichier donne le taux : un detail cite ne suit pas sa boite
     *
     * @return une ligne par produit corrige : nom, avant (null sans taux), apres
     */
    org.json.JSONArray appliquerTvaDuBl(java.util.Map<String, Integer> taux, java.util.Set<String> duFichier,
            String numeroBl, TUser user) throws JSONException;

    /** Code EAN fabricant d'un article : vide, il est efface. */
    JSONObject modifierCodeEanFabricant(String lgFAMILLEID, String code) throws JSONException;

    /**
     * Code EAN actuel d'un article, pour le presenter avant correction.
     *
     * <p>
     * Renvoie aussi le nombre d'articles du groupe - produit et deconditionne - afin que l'ecran puisse annoncer sur
     * quoi portera la correction.
     *
     * @param lgFAMILLEID
     *            article sur lequel l'utilisateur a clique
     */
    JSONObject lireCodeEan(String lgFAMILLEID) throws JSONException;

    List<ArticleDTO> articleSurStock(TUser u, String query, String codeFamile, String codeRayon, String codeGrossiste,
            int nbreMois, int nbreConsommation, int start, int limit, boolean all);

    JSONObject articleSurStock(TUser u, String query, String codeFamile, String codeRayon, String codeGrossiste,
            int nbreMois, int nbreConsommation, int start, int limit) throws JSONException;

    JSONObject comparaisonStock(TUser u, String query, MargeEnum filtreStock, MargeEnum filtreSeuil, String codeFamile,
            String codeRayon, String codeGrossiste, int stock, int seuil, int start, int limit) throws JSONException;

    List<ArticleDTO> comparaisonStock(TUser u, String query, MargeEnum filtreStock, MargeEnum filtreSeuil,
            String codeFamile, String codeRayon, String codeGrossiste, int stock, int seuil, int start, int limit,
            boolean all);

    /**
     * Meme comparaison, mais SANS l'enrichissement ligne a ligne (consommation des six derniers mois, bons de
     * livraison, inventaires, derniere vente).
     *
     * <p>
     * Cet enrichissement coute SIX requetes par article : sur un catalogue entier il en fait des dizaines de milliers,
     * et l'officine a vu une edition bloquer un fil HTTP pendant 327 secondes. Les editions qui n'ont besoin que des
     * stocks et des prix passent par ici.
     */
    List<ArticleDTO> comparaisonStockSansEnrichissement(TUser u, String query, MargeEnum filtreStock,
            MargeEnum filtreSeuil, String codeFamile, String codeRayon, String codeGrossiste, int stock, int seuil);

    Date getDateDerniereVente(String idProduit, String empl);

    Date getDateEntreeStock(String idProduit);

    Date getDateBonLivraison(String idProduit);

    Date getDateInventaire(String idProduit, String empl);

    List<VenteDetailsDTO> produitConsomamation(TUser u, String query, String dtStart, String dtEnd, String id);

    JSONObject produitConsomamation(TUser u, String query, String dtStart, String dtEnd, String id, int start,
            int limit) throws JSONException;

    boolean updateProduitAccount(String id, boolean account);

    /** Liste de la gestion des articles (cases cochees), avec filtre par grossiste (retours du 07/10). */
    JSONObject produitAccounts(String query, String rayon, String filtre, String grossiste, TUser u, int start,
            int limit) throws JSONException;

    /** Coche ou decoche tout le resultat de la recherche (toutes pages) ; simuler : compte seulement. */
    /**
     * Onglets « Produits ordonnancier » / « Produits sensibles » de l'ecran Ordonnancier (cas 3 du 03/11/2026).
     *
     * @param filtre
     *            coches / noncoches / tous
     * @param champ
     *            ordonnancier (is_scheduled) ou sensible (is_sensible)
     */
    JSONObject produitsOrdonnancier(String query, String rayon, String filtre, String champ, TUser u, int start,
            int limit) throws JSONException;

    /** Coche ou decoche UN produit, et le journalise. */
    boolean cocherProduitOrdonnancier(String id, String champ, boolean valeur, TUser u);

    /** Coche ou decoche TOUT le resultat de la recherche ; simuler rend seulement le nombre concerne. */
    JSONObject cocherProduitsOrdonnancierLot(String query, String rayon, String filtre, String champ, boolean valeur,
            boolean simuler, TUser u) throws JSONException;

    JSONObject cocherProduitAccounts(String query, String rayon, String filtre, String grossiste, TUser u,
            boolean coche, boolean simuler);

    JSONObject produitAccounts(String query, String rayon, String filtre, TUser u, int start, int limit)
            throws JSONException;

    JSONObject saisiePerimes(String query, String dtStart, String dtEnd, TUser u, String codeFamile, String codeRayon,
            String codeGrossiste, int start, int limit) throws JSONException;

    List<VenteDetailsDTO> saisiePerimes(String query, String dtStart, String dtEnd, String codeFamile, String codeRayon,
            String codeGrossiste, Integer grouby, int start, int limit, boolean all);

    byte[] exportSaisiePerimesCsv(String query, String dtStart, String dtEnd, String codeFamile, String codeRayon,
            String codeGrossiste) throws IOException;

    byte[] exportSaisiePerimesExcel(String query, String dtStart, String dtEnd, String codeFamile, String codeRayon,
            String codeGrossiste) throws IOException;

    JSONObject createInventaireSaisiePerimes(String query, String dtStart, String dtEnd, String codeFamile,
            String codeRayon, String codeGrossiste) throws JSONException;

    void addLot(AddLot addLot);

    /**
     * Plan du 29/11, point 5 : tous les lots du produit qui ont encore une quantite (numero et date renseignes), quelle
     * que soit leur date, par date de peremption croissante. {total, data}.
     */
    JSONObject lotsDuProduit(String produitId);

    void updateProduitLiteInfo(UpdateProduit updateProduit);

    /**
     * Retours du 23/11 : meme mise a jour, tracee dans le journal au nom de l'utilisateur (null : sans trace). Demande
     * 84 : rend null si la mise a jour est faite, sinon le refus ({@link #PRODUIT_INCONNU},
     * {@link #EMPLACEMENT_INCONNU}) et rien n'est ecrit.
     */
    String updateProduitLiteInfo(UpdateProduit updateProduit, dal.TUser user);

    /** Demande 84 : message du 404 (produit inconnu ou supprime). */
    String PRODUIT_INCONNU = "Ce produit n'existe plus.";
    /** Demande 84 : message du 400 (rayonId fourni qui ne designe aucune zone geographique, dont ALL). */
    String EMPLACEMENT_INCONNU = "Emplacement inconnu.";

    /** Demande 84 : refus de la mise a jour, sans rien ecrire (null : elle peut se faire). */
    String refusLiteInfo(UpdateProduit updateProduit);

    /**
     * Plan du 29/11, point 6 : un code geo rayon ou reserve n'appartient qu'a un produit. Rend {success, conflits:
     * [{champ, code, msg}]} ; un code inchange (celui que le produit porte deja) n'est jamais refuse.
     */
    org.json.JSONObject controlerCodesGeo(String produitId, String codeGeo, String codeGeoReserve);

    /** Liste paginee des produits pour l'ecran MAJ SEUIL (filtres famille, emplacement, classe ABC + recherche). */
    JSONObject majSeuilList(String codeFamille, String zoneGeoId, String search, String classeAbcId, int start,
            int limit);

    /** MAJ groupee de Q1/Q2 par produit : mode SELECTED (ids) ou ALL (filtre moins uncheckedIds). */
    JSONObject majSeuilApply(String mode, String codeFamille, String zoneGeoId, String search, String classeAbcId,
            List<String> ids, List<String> uncheckedIds, Integer q1, Integer q2);

    /** Retours du 23/11 : meme mise a jour, une ligne de journal par article change au nom de l'utilisateur. */
    JSONObject majSeuilApply(String mode, String codeFamille, String zoneGeoId, String search, String classeAbcId,
            List<String> ids, List<String> uncheckedIds, Integer q1, Integer q2, TUser u);

    /**
     * Liste paginee des produits pour l'ecran MAJ SELECTIVE. Memes filtres que l'ecran : emplacement, famille, code
     * tableau, code TVA, code remise, laboratoire, gamme, recherche libre. Chaque ligne porte la valeur actuelle des
     * donnees modifiables, pour que l'on voie ce que l'on s'apprete a changer.
     */
    JSONObject majSelectiveList(String zoneGeoId, String codeFamille, String codeTableau, String codeTvaId,
            String codeRemise, String laboratoireId, String gammeId, String search, int start, int limit);

    /** Valeurs de code tableau reellement presentes dans le fichier articles, pour alimenter le filtre. */
    JSONObject majSelectiveCodesTableau();

    /**
     * MAJ groupee d'UNE seule donnee sur les produits retenus : mode SELECTED (ids coches) ou ALL (tout le filtre,
     * moins les exceptions decochees).
     *
     * @param champ
     *            GROSSISTE, FAMILLE, TVA, CODE_REMISE, CODE_TABLEAU, LABORATOIRE, GAMME, ORDONNANCIER ou REMISE
     * @param valeur
     *            la valeur a affecter, verifiee avant toute ecriture pour les champs qui referencent une autre table
     */
    JSONObject majSelectiveApply(String mode, String zoneGeoId, String codeFamille, String codeTableau,
            String codeTvaId, String codeRemise, String laboratoireId, String gammeId, String search, List<String> ids,
            List<String> uncheckedIds, String champ, String valeur);

    /** Retours du 23/11 : meme mise a jour, une ligne de journal par article change au nom de l'utilisateur. */
    JSONObject majSelectiveApply(String mode, String zoneGeoId, String codeFamille, String codeTableau,
            String codeTvaId, String codeRemise, String laboratoireId, String gammeId, String search, List<String> ids,
            List<String> uncheckedIds, String champ, String valeur, TUser u);

    byte[] buildComparaisonExcel(TUser u, String query, MargeEnum filtreStock, MargeEnum filtreSeuil, String codeFamile,
            String codeRayon, String codeGrossiste, int stock, int seuil) throws JSONException;

    byte[] buildComparaisonCsv(TUser u, String query, MargeEnum filtreStock, MargeEnum filtreSeuil, String codeFamile,
            String codeRayon, String codeGrossiste, int stock, int seuil) throws JSONException;

    JSONObject createInventaireComparaison(TUser u, String query, MargeEnum filtreStock, MargeEnum filtreSeuil,
            String codeFamile, String codeRayon, String codeGrossiste, int stock, int seuil) throws JSONException;

    /**
     * Ordre des actions de la fiche article et nombre d'entre elles affichees en icone. Renvoie les valeurs livrees par
     * defaut si le parametrage n'a jamais ete pose.
     */
    JSONObject actionsConfig();

    /** Enregistre l'ordre des actions et le nombre d'icones dans t_parameters. */
    JSONObject enregistrerActionsConfig(String ordre, int nbIcones);
}
