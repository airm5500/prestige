package rest.service.impl;

import dal.TFamille;
import dal.TFamilleGrossiste;
import dal.TGrossiste;
import dal.TSuggestionOrder;
import java.util.Collection;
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
 * en 7 minutes. Chaque methode ouvre ici sa propre transaction (REQUIRES_NEW) : en-tetes, puis les lignes d'UN produit,
 * dans l'ordre croissant des produits. La suggestion ne tient ainsi jamais plus d'une fiche a la fois, et ne peut plus
 * fermer un cycle. Test : src/test/e2e/perf/interblocage-indicateur.sh, scenario 6.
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
        final String familleId;
        final String grossisteId;
        final int quantite;
        final List<String> couplesActifs;

        public Ligne(String suggestionId, String familleId, String grossisteId, int quantite,
                List<String> couplesActifs) {
            this.suggestionId = suggestionId;
            this.familleId = familleId;
            this.grossisteId = grossisteId;
            this.quantite = quantite;
            this.couplesActifs = couplesActifs;
        }
    }

    /** En-tete de suggestion valide tout de suite (les lignes, ecrites dans d'autres transactions, s'y rattachent). */
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public String creerEntete(String grossisteId, String statut) {
        TGrossiste grossiste = em.find(TGrossiste.class, grossisteId);
        return SuggestionImpl.nouvelleEntete(em, grossiste, statut).getLgSUGGESTIONORDERID();
    }

    /**
     * Lignes d'un meme produit (un produit peut etre suggere a plusieurs grossistes), dans une transaction : validees
     * ensemble, ou annulees ensemble si l'une echoue (l'exception remonte a l'appelant).
     */
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public void ecrireLignesProduit(List<Ligne> lignes) {
        for (Ligne l : lignes) {
            TSuggestionOrder suggestion = em.find(TSuggestionOrder.class, l.suggestionId);
            TFamille famille = em.find(TFamille.class, l.familleId);
            TGrossiste grossiste = em.find(TGrossiste.class, l.grossisteId);
            Map<String, List<TFamilleGrossiste>> couples = null;
            if (l.couplesActifs != null) {
                couples = Collections.singletonMap(l.familleId,
                        l.couplesActifs.stream().map(id -> em.find(TFamilleGrossiste.class, id))
                                .filter(Objects::nonNull).collect(Collectors.toList()));
            }
            SuggestionImpl.initTSuggestionOrderDetail(em, suggestion, famille, grossiste, l.quantite, couples);
        }
    }

    /** En-tetes restes sans ligne (toutes leurs lignes en erreur). */
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public void retirerEntetes(Collection<String> suggestionIds) {
        for (String id : suggestionIds) {
            TSuggestionOrder suggestion = em.find(TSuggestionOrder.class, id);
            if (suggestion != null) {
                em.remove(suggestion);
            }
        }
    }
}
