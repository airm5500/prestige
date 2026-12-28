package rest.service;

import commonTasks.dto.ArticleDTO;
import commonTasks.dto.VenteDetailsDTO;
import dal.*;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.dto.SuggestionDTO;
import rest.service.dto.SuggestionOrderDetailDTO;

import javax.ejb.Local;
import java.time.LocalDate;
import java.util.List;
import java.util.Set;
import rest.service.dto.ArticleCsvDTO;

/**
 *
 * @author Kobena
 */
@Local

public interface SuggestionService {

    void makeSuggestionAuto(TFamilleStock familleStock, TFamille famille);

    void makeSuggestionAuto(String preenregistrement);

    Integer getQuantityReapportByCodeGestionArticle(TFamilleStock familleStock, TFamille famille);

    List<TCalendrier> nombresJourVente(LocalDate begin);

    List<TSuggestionOrderDetails> findFamillesBySuggestion(String suggestionId);

    JSONObject makeSuggestion(List<VenteDetailsDTO> datas) throws JSONException;

    JSONObject makeSuggestionFromArticleInvendus(List<ArticleDTO> datas, TUser tu) throws JSONException;

    /**
     * Suggestion de commande depuis une garde (retour du 08/09, H3) : une suggestion par grossiste du produit, la
     * quantite proposee etant la quantite vendue pendant la garde. Les produits sans grossiste ou deconditionnes sont
     * ignores et comptes.
     */
    JSONObject makeSuggestionDepuisGarde(java.util.Map<String, Long> quantitesParProduit, TUser tu);

    /** La meme, avec le commentaire porte par chaque suggestion creee (200 caracteres au plus). */
    JSONObject makeSuggestionDepuisGarde(java.util.Map<String, Long> quantitesParProduit, TUser tu, String commentaire);

    JSONObject makeSuggestion(Set<VenteDetailsDTO> datas) throws JSONException;

    JSONObject findCHDetailStock(String idProduit, String emplacement);

    void proccessSuggetion(TFamille famille, TEmplacement emplacementId);

    /**
     * Quantite que la suggestion automatique proposerait pour ce produit aujourd'hui (liste « sous seuil, a decider »).
     * 0 si le produit n'a pas de stock a cet emplacement.
     */
    int quantiteProposee(String familleId, TEmplacement emplacement);

    /**
     * Fenetre « Sous seuil, a decider » (28/12) : met les produits dans une nouvelle suggestion manuelle par grossiste,
     * ou dans celle de {@code suite} qui a le meme grossiste. Un produit sans grossiste est ignore.
     *
     * @return les produits ajoutes, par identifiant de suggestion
     */
    java.util.Map<String, List<String>> creerDepuisSousSeuil(List<String> famillesIds, TEmplacement emplacement,
            String commentaire, List<String> suite);

    /** Motifs des produits retires d'une suggestion (t_suggestion_ligne_retiree). */
    String MOTIF_SUPPRESSION_USER = "SUPPRESSION_USER";

    String MOTIF_SUPPRESSION_EQUIVALENCE_DCI = "SUPPRESSION_EQUIVALENCE_DCI";

    /** Plan du 17/12, point 11 : produit deja present dans une autre suggestion (commandees comprises). */
    String MOTIF_DEJA_EN_SUGGESTION = "DEJA_EN_SUGGESTION";

    /** Statuts du plan d'octobre (1.3) : dernier produit traite, puis commande passee. */
    String STATUT_CLOTUREE = "cloturee";

    String STATUT_COMMANDEE = "commandee";

    /**
     * Plan du 20/12, point 2 : suggestion versee dans une autre par une fusion. Gardee (sans ligne) pour que la
     * provenance de la cible se verifie ; hors de la liste par defaut, retrouvee par le filtre « Fusionnée ».
     */
    String STATUT_FUSIONNEE = "fusionnee";

    String MODE_COMMANDE_CSV = "CSV";

    String MODE_COMMANDE_PHARMAML = "PHARMAML";

    String MODE_COMMANDE_MANUEL = "MANUEL";

    java.util.Set<String> MODES_COMMANDE = java.util.Set.of(MODE_COMMANDE_CSV, MODE_COMMANDE_PHARMAML,
            MODE_COMMANDE_MANUEL);

    /** Dernier produit traite : statut « Clôturée » (sans effet sur une suggestion deja commandee). */
    JSONObject cloturer(String suggestionId);

    /** Statut « Commandée », avec la date, le mode (CSV, PHARMAML, MANUEL), l'utilisateur et la commande creee. */
    JSONObject marquerCommandee(String suggestionId, String mode, String orderId, TUser user);

    /** Plan d'octobre 1.5 : ce que la confirmation de « Commander par PharmaML » affiche. */
    JSONObject apercuCommandePharmaMl(String suggestionId);

    /** Commande creee depuis la suggestion (reprise si l'envoi doit etre relance). */
    void lierCommande(String suggestionId, String orderId);

    /** Liste filtree par statut (vide = tous). */
    JSONObject fetch(String query, String statut, int start, int limit);

    void removeItem(String itemId);

    /** Suppression d'une ligne, copiee d'abord dans les produits retires au nom de l'utilisateur. */
    void removeItem(String itemId, String userId);

    /**
     * Retire des lignes couvertes par des equivalents DCI. Cle : ligne ; valeur : quantite de reliquat (0 = retrait
     * simple). Les reliquats vont dans UNE nouvelle suggestion du meme grossiste, commentee « Reliquat substitution ».
     */
    JSONObject retirerLignesCouvertes(String suggestionId, java.util.Map<String, Integer> reliquats, TUser user);

    /** Plan du 17/12, point 11 : lignes de la suggestion dont le produit est dans une autre suggestion. */
    JSONObject dejaEnSuggestion(String suggestionId);

    /**
     * Plan du 17/12, point 11 : retire ces lignes (motif DEJA_EN_SUGGESTION, recuperables par « Produits retires »).
     * Refuse si la suggestion est commandee, ou si le nombre a change depuis l'affichage ({@code attendu}).
     */
    JSONObject retirerDejaEnSuggestion(String suggestionId, int attendu, TUser user);

    /** Produits retires de la suggestion et pas encore ramenes. */
    JSONObject lignesRetirees(String suggestionId);

    /** Ramene des produits retires (cle : retrait ; valeur : quantite, 0 = quantite d'origine). */
    JSONObject ramenerLignes(String suggestionId, java.util.Map<String, Integer> quantites);

    SuggestionDTO getSuggestionAmount(String suggestionId);

    void addItem(SuggestionOrderDetailDTO suggestionOrderDetail);

    /**
     * Plan du 08/11 (11.1) : rang (a partir de 0) de la ligne du produit dans la liste de la suggestion, dans l'ordre
     * de la grille (nom, puis identifiant de ligne) ; -1 si le produit n'y est pas.
     */
    int rangDansSuggestion(String suggestionId, String familleId);

    void updateItemSeuil(SuggestionOrderDetailDTO suggestionOrderDetail);

    void updateItemQteCmde(SuggestionOrderDetailDTO suggestionOrderDetail);

    void updateItemQtePrixPaf(SuggestionOrderDetailDTO suggestionOrderDetail);

    void updateItemQtePrixVente(SuggestionOrderDetailDTO suggestionOrderDetail);

    SuggestionDTO create(SuggestionDTO suggestion);

    JSONObject fetch(String query, int start, int limit);

    void setToPending(String id);

    /**
     * Plan du 20/12, point 2 : motif du refus si la suggestion ne peut plus etre modifiee ni commandee (source
     * fusionnee), null sinon. Decision du 21/12 : la cible d'une fusion n'est plus verrouillee.
     */
    String refusVerrou(String suggestionId);

    /** Decision du 21/12 : texte du garde-fou (lignes deja commandees), vide si aucune. */
    String gardeFou(String suggestionId);

    /**
     * Garde-fou cote serveur (21/12) : motif du refus si la suggestion contient des lignes deja commandees et que la
     * commande n'a pas ete confirmee par le second clic de l'ecran ({@code confirmeDejaCommandee=1}), null sinon.
     */
    String refusGardeFou(String suggestionId, String confirme);

    JSONObject diagnosticProduit(String query, int start, int limit) throws JSONException;

    JSONObject diagnosticManques(int start, int limit) throws JSONException;

    JSONObject creerSuggestionDepuisDiagnostic(List<String> famillesIds) throws JSONException;

    void makeSuggestionAuto(List<TPreenregistrementDetail> list, TEmplacement emplacementId);

    JSONObject fetchItems(String orderId, String search, int start, int limit);

    void cleanSuggestion(String suggestionId, TUser tUser);

    /**
     * Plan du 08/11, point 11.5 : a l'ouverture d'une suggestion, nettoyage si KEY_NETTOYER_SUGGESTION_OUVERTURE vaut
     * 1.
     *
     * @return nombre de lignes retirees, ou -1 si le parametre est a 0 (rien n'est fait)
     */
    int nettoyerALOuverture(String suggestionId, TUser tUser);

    /**
     * Plan du 21/11, point 4.1 : nombre de lignes que « Nettoyer la suggestion » retirerait maintenant (meme regle),
     * sans rien retirer. Sert au bandeau de la suggestion ouverte. Plan du 03/12 (points 8 et 17) : 0 pour une
     * suggestion qui n'est pas automatique.
     */
    int compterANettoyer(String suggestionId, TUser tUser);

    /**
     * Suppression d'une suggestion entiere. 09/12 : ecrite dans le journal (t_event_log, type « Suggestions de commande
     * ») avec l'utilisateur de la session, la reference, le grossiste et les produits (CIP, nom, quantite).
     */
    void deleteSuggestion(String suggestionId);

    /**
     * 09/12 (produits sous seuil non suggeres, point 2) : recalcule la suggestion automatique des produits donnes, avec
     * les memes controles que la vente (proccessSuggetion). Appele apres la cloture d'une reception : un produit livre
     * en quantite insuffisante, ou non livre, reste sous son seuil et doit etre resuggere sans attendre sa prochaine
     * vente. Rend le nombre de produits presents dans une suggestion automatique apres le calcul.
     */
    int recalculerProduits(java.util.Collection<String> famillesIds, TEmplacement emplacement);

    boolean changeGrossiste(String suggestionId, String grossisteId);

    void mergeSuggestion(String suggestionId, String grossisteId);

    List<ArticleCsvDTO> buildBySuggestion(String suggestionId);

    /** Produits desactives de la suggestion, absents du fichier du grossiste : « CIP designation » (plan du 27/12). */
    List<String> produitsHorsFichier(String suggestionId);

    JSONObject suggererQteReappro(Set<VenteDetailsDTO> datas);

    /** Cree une suggestion VIDE de type manuelle (statut is_Process) pour le grossiste donne. */
    JSONObject createSuggestionManuelle(String grossisteId);

    /**
     * Fusionne les suggestions cochees (au moins deux) comme la fusion des commandes en cours : les lignes s'ajoutent,
     * les doublons de produit additionnent leurs quantites. Plan du 20/12, point 2 : les sources sont gardees, sans
     * ligne, au statut « fusionnee » ; la provenance est ecrite dans t_suggestion_fusion ; le resultat devient «
     * cloturee » (verrouillee) si aucune source n'est encore modifiable, « is_Process » (manuelle) sinon. Quand les
     * suggestions melent plusieurs grossistes, grossisteCibleId designe celui qui porte la fusion ; s'il manque, la
     * reponse liste les grossistes possibles (choixGrossisteRequis) pour que l'ecran fasse choisir.
     */
    JSONObject mergeSuggestionSelection(List<String> suggestionIds, String grossisteCibleId);

    /**
     * Eclate une suggestion en {@code nombre} suggestions manuelles, decoupees par nombre de lignes.
     *
     * <p>
     * L'inverse de la fusion : une commande trop grande en nombre de lignes pour etre traitee d'un seul coup est
     * decoupee en morceaux egaux. Aucune ligne n'est perdue ni dupliquee, et la suggestion de depart garde sa reference
     * en devenant le premier morceau.
     */
    JSONObject eclaterSuggestion(String suggestionId, int nombre);

}
