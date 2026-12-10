package rest.service.impl;

import dal.TFamille;
import dal.TFamilleGrossiste;
import dal.TGrossiste;
import dal.TSuggestionOrder;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;
import javax.ejb.Stateless;
import javax.ejb.TransactionAttribute;
import javax.ejb.TransactionAttributeType;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;

/**
 * Ecriture de la suggestion par quantites vendues (ecran Recap articles vendus) en transactions courtes.
 * <p>
 * Interblocages du 10/12 (essai de charge a 15 postes, apres V8.4.8) : ecrite en une seule transaction de 15 a 20 s, la
 * suggestion gardait le verrou exclusif de chaque fiche dont le declencheur changeait l'etat de commande, jusqu'a la
 * fin. Une caisse qui tenait le compteur de references attendait l'une de ces fiches pour inserer sa ligne de vente,
 * une autre caisse tenait sa fiche et attendait le compteur, et la suggestion attendait cette fiche : 11 interblocages
 * en 7 minutes. Ici, une transaction (REQUIRES_NEW) par produit, dans l'ordre croissant des produits : ses lignes, ses
 * couples crees et, avec la premiere ligne validee d'un grossiste, l'en-tete de la suggestion (jamais d'en-tete sans
 * ligne, meme apres un arret au milieu ; relecture Codex n° 2, point 5). La suggestion ne tient ainsi jamais plus d'une
 * fiche a la fois, et ne peut plus fermer un cycle. Test : src/test/e2e/perf/interblocage-indicateur.sh, scenario 6.
 * <p>
 * Les lignes sont ecrites par les memes methodes que le reste de SuggestionImpl (couple produit-grossiste, prix).
 */
@Stateless
public class EcritureSuggestionLots {

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    /**
     * Ligne a ecrire, par identifiants (les entites du service appelant appartiennent a une autre transaction).
     * {@code couplesActifs} : identifiants des couples actifs du produit chez le grossiste, deja lus par lot ; null si
     * la lecture groupee a echoue (le couple est alors cherche, ou cree, comme avant).
     */
    public static final class Ligne {
        final String suggestionId;
        /** en-tete deja cree par une ligne validee plus tot ; sinon il est cree ici, avec cette ligne */
        final boolean enteteDejaCree;
        final String statutEntete;
        final String familleId;
        final String grossisteId;
        final int quantite;
        final List<String> couplesActifs;

        public Ligne(String suggestionId, boolean enteteDejaCree, String statutEntete, String familleId,
                String grossisteId, int quantite, List<String> couplesActifs) {
            this.suggestionId = suggestionId;
            this.enteteDejaCree = enteteDejaCree;
            this.statutEntete = statutEntete;
            this.familleId = familleId;
            this.grossisteId = grossisteId;
            this.quantite = quantite;
            this.couplesActifs = couplesActifs;
        }
    }

    /**
     * Lignes d'un meme produit (un produit peut etre suggere a plusieurs grossistes), dans une transaction : validees
     * ensemble, ou annulees ensemble si l'une echoue (l'exception remonte a l'appelant).
     */
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public void ecrireLignesProduit(List<Ligne> lignes) {
        for (Ligne l : lignes) {
            TGrossiste grossiste = em.find(TGrossiste.class, l.grossisteId);
            TSuggestionOrder suggestion = em.find(TSuggestionOrder.class, l.suggestionId);
            if (l.enteteDejaCree) {
                /*
                 * relecture Codex n° 2, point 2 : suggestion close, commandee ou supprimee par un autre poste pendant
                 * la generation : la ligne est refusee (produit signale « Erreur technique »). Verrou partage, le meme
                 * que celui du declencheur d'insertion : une cloture attend la fin de ce produit.
                 */
                List<?> statut = em
                        .createNativeQuery("SELECT str_STATUT FROM t_suggestion_order"
                                + " WHERE lg_SUGGESTION_ORDER_ID = ? LOCK IN SHARE MODE")
                        .setParameter(1, l.suggestionId).getResultList();
                if (suggestion == null || statut.isEmpty() || !l.statutEntete.equals(statut.get(0))) {
                    throw new IllegalStateException(
                            "Suggestion " + l.suggestionId + " close ou retiree pendant sa generation");
                }
            } else if (suggestion == null) {
                suggestion = SuggestionImpl.nouvelleEntete(em, l.suggestionId, grossiste, l.statutEntete);
            }
            TFamille famille = em.find(TFamille.class, l.familleId);
            Map<String, List<TFamilleGrossiste>> couples = null;
            if (l.couplesActifs != null) {
                couples = Collections.singletonMap(l.familleId,
                        l.couplesActifs.stream().map(id -> em.find(TFamilleGrossiste.class, id))
                                .filter(Objects::nonNull).collect(Collectors.toList()));
            }
            SuggestionImpl.initTSuggestionOrderDetail(em, suggestion, famille, grossiste, l.quantite, couples);
        }
    }
}
