package rest.service.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import lombok.ToString;

/**
 *
 * @author koben
 */
@NoArgsConstructor
@AllArgsConstructor
@ToString
@Builder
@Getter
@Setter
public class BalanceParamsDTO {

    private String dtStart;
    private String dtEnd;
    private boolean checked;
    private String emplacementId;
    private Boolean excludeSome;
    private boolean toPrint;
    @Builder.Default
    private boolean excludeStatement = true;
    @Builder.Default
    private boolean flagedStatement = true;
    private boolean removeUg;
    private boolean vnoOnly;
    private boolean byDay;
    private boolean byMonth;
    private boolean showAllAmount;
    private String query;
    private int start;
    private int limi;
    private boolean all;
    /** Retour des tests du 09/09 : joindre la repartition par taux de TVA a la vue de la balance. */
    private boolean avecTva;
    /**
     * Menus par paire du 18/12 : true (par defaut, comportement des appelants existants) = chiffre « sans produits
     * coches » (lignes hors chiffre d'affaires du menu « produits », t_preenregistrement_detail.bool_ACCOUNT = 0,
     * retirees) ; false = chiffre « tout compris ».
     */
    @Builder.Default
    private boolean sansCoches = true;
    /**
     * Unites gratuites (conception validee le 20/12) : false (par defaut, comportement d'avant) = la part UG
     * enregistree avec la vente est retiree quand le site a KEY_CHECK_UG = 1 (« UG deduites ») ; true = elle n'est pas
     * retiree, chiffre complet (« UG comptees »). Sans effet quand KEY_CHECK_UG = 0.
     */
    private boolean avecUg;
}
