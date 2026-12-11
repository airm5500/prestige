package rest.service.impl;

import dal.TFamille;
import dal.TFamilleGrossiste;
import dal.TGrossiste;
import dal.TSuggestionOrder;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.logging.Level;
import java.util.logging.Logger;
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

    private static final Logger LOG = Logger.getLogger(EcritureSuggestionLots.class.getName());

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
     * SKIP LOCKED (MariaDB 10.6 et plus, MySQL 8 et plus) : lu une fois par serveur (SELECT VERSION()). Sans lui, ou si
     * la requete echoue, l'ecriture revient a un produit par transaction (une seule fiche tenue a la fois, plus lent),
     * jamais une erreur SQL montree a l'utilisateur.
     */
    private static volatile Boolean skipLocked;

    /** Version du serveur acceptant FOR UPDATE SKIP LOCKED (MariaDB >= 10.6, MySQL >= 8.0) ; inconnue : non. */
    static boolean accepteSkipLocked(String version) {
        if (version == null) {
            return false;
        }
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("^(\\d+)\\.(\\d+)").matcher(version.trim());
        if (!m.find()) {
            return false;
        }
        int majeur = Integer.parseInt(m.group(1));
        int mineur = Integer.parseInt(m.group(2));
        if (version.toLowerCase().contains("mariadb")) {
            return majeur > 10 || (majeur == 10 && mineur >= 6);
        }
        // MySQL : 8.0 et plus ; une MariaDB sans le mot dans sa version porte un numero 10.x ou 11.x
        if (majeur >= 10) {
            return majeur > 10 || mineur >= 6;
        }
        return majeur >= 8;
    }

    /** Lots possibles sur ce serveur (lu une fois ; force a non par -Dprestige.suggestion.sansSkipLocked=true). */
    public boolean lotsPossibles() {
        if (Boolean.getBoolean("prestige.suggestion.sansSkipLocked")) {
            return false;
        }
        Boolean b = skipLocked;
        if (b == null) {
            try {
                Object v = em.createNativeQuery("SELECT VERSION()").getSingleResult();
                b = accepteSkipLocked(v == null ? null : v.toString());
            } catch (RuntimeException e) {
                LOG.log(Level.WARNING, "Version du serveur illisible : suggestion ecrite produit par produit", e);
                b = Boolean.FALSE;
            }
            skipLocked = b;
        }
        return b;
    }

    /** SKIP LOCKED refuse par le serveur : plus de lots jusqu'au prochain redemarrage. */
    void lotsImpossibles() {
        skipLocked = Boolean.FALSE;
    }

    /**
     * Un lot de produits (une centaine), dans l'ordre croissant, en une transaction. Les fiches du lot sont prises en
     * FOR UPDATE SKIP LOCKED : une fiche tenue par un autre poste (une caisse) est sautee, sans attente ; la suggestion
     * n'attend donc jamais une fiche en en tenant d'autres et ne peut pas fermer un cycle avec les caisses. Renvoie les
     * produits sautes (a repasser). Une erreur annule tout le lot (l'appelant le reprend produit par produit).
     */
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public List<String> ecrireLot(List<List<Ligne>> produits) {
        List<String> ids = produits.stream().map(p -> p.get(0).familleId).collect(Collectors.toList());
        String marques = ids.stream().map(x -> "?").collect(Collectors.joining(","));
        javax.persistence.Query q = em.createNativeQuery("SELECT lg_FAMILLE_ID FROM t_famille WHERE lg_FAMILLE_ID IN ("
                + marques + ") ORDER BY lg_FAMILLE_ID FOR UPDATE SKIP LOCKED");
        for (int i = 0; i < ids.size(); i++) {
            q.setParameter(i + 1, ids.get(i));
        }
        List<?> lus;
        try {
            lus = q.getResultList();
        } catch (RuntimeException e) {
            lotsImpossibles();
            throw e;
        }
        Set<String> pris = lus.stream().map(String::valueOf).collect(Collectors.toCollection(HashSet::new));
        if (!pris.isEmpty()) {
            // fiches lues d'un coup : les em.find qui suivent les trouvent sans requete
            em.createQuery("SELECT f FROM TFamille f WHERE f.lgFAMILLEID IN :ids", TFamille.class)
                    .setParameter("ids", new ArrayList<>(pris)).getResultList();
        }
        List<String> sautes = new ArrayList<>();
        List<Ligne> aEcrire = new ArrayList<>();
        for (List<Ligne> produit : produits) {
            String f = produit.get(0).familleId;
            if (pris.contains(f)) {
                aEcrire.addAll(produit);
            } else {
                sautes.add(f);
            }
        }
        if (aEcrire.isEmpty()) {
            return sautes;
        }
        /*
         * Lectures groupees, avant toute ecriture (une requete par lot, pas par ligne : chaque requete native par ligne
         * forcait aussi l'ecriture de tout le contexte). Statut des en-tetes deja crees, en verrou partage (relecture
         * Codex n° 2, point 2) : une suggestion close, commandee ou supprimee entre-temps annule le lot, repris produit
         * par produit (seuls les produits de cette suggestion sont alors refuses).
         */
        List<String> entetes = aEcrire.stream().filter(l -> l.enteteDejaCree).map(l -> l.suggestionId).distinct()
                .collect(Collectors.toList());
        if (!entetes.isEmpty()) {
            javax.persistence.Query st = em.createNativeQuery(
                    "SELECT lg_SUGGESTION_ORDER_ID, str_STATUT FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID IN ("
                            + entetes.stream().map(x -> "?").collect(Collectors.joining(",")) + ") LOCK IN SHARE MODE");
            for (int i = 0; i < entetes.size(); i++) {
                st.setParameter(i + 1, entetes.get(i));
            }
            Map<String, String> statuts = new java.util.HashMap<>();
            for (Object o : st.getResultList()) {
                Object[] r = (Object[]) o;
                statuts.put(String.valueOf(r[0]), String.valueOf(r[1]));
            }
            for (Ligne l : aEcrire) {
                if (l.enteteDejaCree && !l.statutEntete.equals(statuts.get(l.suggestionId))) {
                    throw new IllegalStateException(
                            "Suggestion " + l.suggestionId + " close ou retiree pendant sa generation");
                }
            }
            em.createQuery("SELECT s FROM TSuggestionOrder s WHERE s.lgSUGGESTIONORDERID IN :ids",
                    TSuggestionOrder.class).setParameter("ids", entetes).getResultList();
        }
        List<String> couples = aEcrire.stream().filter(l -> l.couplesActifs != null)
                .flatMap(l -> l.couplesActifs.stream()).distinct().collect(Collectors.toList());
        for (List<String> part : SuggestionImpl.lots(couples, 500)) {
            em.createQuery("SELECT c FROM TFamilleGrossiste c WHERE c.lgFAMILLEGROSSISTEID IN :ids",
                    TFamilleGrossiste.class).setParameter("ids", part).getResultList();
        }
        for (Ligne l : aEcrire) {
            ecrireLigne(l, false);
        }
        return sautes;
    }

    /**
     * Dernier recours, et repli sans SKIP LOCKED : les lignes d'un seul produit (un produit peut etre suggere a
     * plusieurs grossistes), dans une transaction, avec l'attente normale. La transaction ne tient aucune autre fiche
     * pendant cette attente. Validees ensemble, ou annulees ensemble (l'exception remonte a l'appelant).
     */
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public void ecrireLignesProduit(List<Ligne> lignes) {
        for (Ligne l : lignes) {
            ecrireLigne(l, true);
        }
    }

    /** {@code verifierEntete} : faux quand le lot a deja relu le statut des en-tetes, en verrou partage. */
    private void ecrireLigne(Ligne l, boolean verifierEntete) {
        TGrossiste grossiste = em.find(TGrossiste.class, l.grossisteId);
        TSuggestionOrder suggestion = em.find(TSuggestionOrder.class, l.suggestionId);
        if (l.enteteDejaCree && verifierEntete) {
            /*
             * relecture Codex n° 2, point 2 : suggestion close, commandee ou supprimee par un autre poste pendant la
             * generation : la ligne est refusee (produit signale « Erreur technique »). Verrou partage, le meme que
             * celui du declencheur d'insertion : une cloture attend la fin de la transaction.
             */
            List<?> statut = em
                    .createNativeQuery("SELECT str_STATUT FROM t_suggestion_order"
                            + " WHERE lg_SUGGESTION_ORDER_ID = ? LOCK IN SHARE MODE")
                    .setParameter(1, l.suggestionId).getResultList();
            if (suggestion == null || statut.isEmpty() || !l.statutEntete.equals(statut.get(0))) {
                throw new IllegalStateException(
                        "Suggestion " + l.suggestionId + " close ou retiree pendant sa generation");
            }
        } else if (suggestion == null && !l.enteteDejaCree) {
            suggestion = SuggestionImpl.nouvelleEntete(em, l.suggestionId, grossiste, l.statutEntete);
        }
        TFamille famille = em.find(TFamille.class, l.familleId);
        Map<String, List<TFamilleGrossiste>> couples = null;
        if (l.couplesActifs != null) {
            couples = Collections.singletonMap(l.familleId,
                    l.couplesActifs.stream().map(id -> em.find(TFamilleGrossiste.class, id)).filter(Objects::nonNull)
                            .collect(Collectors.toList()));
        }
        SuggestionImpl.initTSuggestionOrderDetail(em, suggestion, famille, grossiste, l.quantite, couples);
    }
}
